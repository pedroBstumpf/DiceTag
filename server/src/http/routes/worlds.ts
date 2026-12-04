import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context';
import { MAX_WORLDS, type WorldItem } from '../../domain';
import { HttpError, badRequest, conflict, notFound, parse } from '../../lib/errors';
import { idSchema, newId } from '../../lib/ids';
import { unsafeJsonReason } from '../../lib/safe-json';
import { cleanRichTextFields } from '../../security/rich-text';
import { text } from '../../lib/schemas';
import { MAX_WORLD_ITEMS, type WorldRecord } from '../../repositories/worlds';
import type { RealtimeHub } from '../../realtime/hub';
import { requireAuth, requireOwner } from '../plugins/auth';

/** Tamanho máximo de um item do Worldbuild salvo (JSON). Documentos longos cabem com folga. */
const MAX_ITEM_BYTES = 2 * 1024 * 1024;

const nameBody = z.strictObject({ name: text(1, 60) });
// Parâmetros vêm do roteador (rotas aninhadas trazem outros): valida só os usados
const worldParams = z.object({ id: idSchema });
const itemParams = z.object({ id: idSchema, itemId: idSchema });
const deleteBody = z.strictObject({ ids: z.array(idSchema).min(1).max(1000) });
/** Versão lida por quem grava (0 = item novo). Vem na URL: o corpo é o próprio item. */
const itemQuery = z.strictObject({ version: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional() });

/**
 * Campos comuns de todo item do Worldbuild (`WorldItem` do front-end). Os demais campos variam
 * por tipo (conteúdo do documento, eventos da linha do tempo, ficha do NPC…) e passam pelos
 * limites de `safe-json`. Texto rico (HTML do Tiptap: documentos, anotações da ficha do NPC) é
 * limpo antes de gravar (`cleanRichTextFields`): só as tags e os atributos que o editor gera.
 */
const itemBody = z.looseObject({
  id: idSchema,
  type: z.enum(['folder', 'document', 'timeline', 'image', 'item', 'npc', 'race']),
  name: z.string().max(200),
  parentId: idSchema.nullable(),
  createdAt: z.number().int().min(0),
  updatedAt: z.number().int().min(0),
});

/**
 * /api/worlds — mundos da conta (até MAX_WORLDS) e os itens do Worldbuild de cada um.
 * Só o dono acessa; mundo de outra conta = 404.
 */
export async function worldRoutes(app: FastifyInstance, ctx: AppContext, hub: RealtimeHub): Promise<void> {
  /** Mundo da conta, numa consulta com o dono (404 se não existe ou é de outra pessoa). */
  const ownWorld = (req: FastifyRequest): WorldRecord => {
    const { user } = requireAuth(req);
    const { id } = parse(worldParams, req.params);
    const world = ctx.worlds.findOwned(id, user.id);
    if (!world) throw notFound('Mundo não encontrado.');
    return world;
  };

  // --- Mundos ----------------------------------------------------------------

  app.get('/worlds', async (req) => ({ worlds: ctx.worlds.listByOwner(requireAuth(req).user.id) }));

  app.post('/worlds', async (req, reply) => {
    const { user } = requireOwner(req);
    const { name } = parse(nameBody, req.body);
    if (ctx.worlds.countByOwner(user.id) >= MAX_WORLDS) throw conflict(`Limite de ${MAX_WORLDS} mundos atingido.`);
    const world: WorldRecord = { id: newId(), ownerId: user.id, name, createdAt: Date.now() };
    ctx.worlds.create(world);
    return reply.code(201).send({ world });
  });

  app.patch('/worlds/:id', async (req) => {
    const world = ownWorld(req);
    const { name } = parse(nameBody, req.body);
    ctx.worlds.rename(world.id, world.ownerId, name);
    return { world: { ...world, name } };
  });

  /** Excluir: só se nenhuma mesa se passa nele e se sobrar outro mundo. Apaga itens e arquivos. */
  app.delete('/worlds/:id', async (req, reply) => {
    const world = ownWorld(req);
    if (ctx.tables.countByWorld(world.id) > 0) throw conflict('Há mesas que se passam neste mundo.');
    if (ctx.worlds.countByOwner(world.ownerId) <= 1) throw conflict('Não é possível excluir o único mundo.');
    const fileIds = ctx.files.idsByWorld(world.id);
    ctx.worlds.delete(world.id, world.ownerId);
    await ctx.files.delete(fileIds);
    return reply.code(204).send();
  });

  // --- Itens do Worldbuild ------------------------------------------------------

  /** Itens do mundo e a versão de cada um (quem grava informa a versão que leu). */
  app.get('/worlds/:id/items', async (req) => {
    const world = ownWorld(req);
    return { items: ctx.worlds.listItems(world.id, world.ownerId), versions: ctx.worlds.itemVersions(world.id, world.ownerId) };
  });

  /** Um item e a versão dele (o mestre busca só o que mudou desde que leu). */
  app.get('/worlds/:id/items/:itemId', async (req) => {
    const world = ownWorld(req);
    const { itemId } = parse(itemParams, req.params);
    const found = ctx.worlds.findItemVersioned(world.id, itemId);
    if (!found) throw notFound('Item não encontrado.');
    return found;
  });

  /**
   * Cria ou substitui um item (o id da URL precisa ser o do corpo). `?version=` é a versão lida por
   * quem grava (0 = item novo): se o item mudou desde então, responde 409 com o item e a versão
   * atuais, sem gravar (quem grava junta as mudanças e tenta de novo). Sem `version`, grava direto.
   */
  app.put('/worlds/:id/items/:itemId', { bodyLimit: MAX_ITEM_BYTES + 1024 }, async (req, reply) => {
    const world = ownWorld(req);
    const { itemId } = parse(itemParams, req.params);
    const { version: expected } = parse(itemQuery, req.query);
    const parsed = parse(itemBody, req.body);
    if (parsed.id !== itemId) throw badRequest('O id do item não confere.');
    const unsafe = unsafeJsonReason(parsed);
    if (unsafe) throw badRequest(`Item recusado: ${unsafe}.`);
    const item = cleanRichTextFields(parsed);
    const json = JSON.stringify(item);
    if (Buffer.byteLength(json) > MAX_ITEM_BYTES) throw new HttpError(413, 'Item grande demais.');
    if (!ctx.worlds.hasItem(world.id, itemId) && ctx.worlds.countItems(world.id) >= MAX_WORLD_ITEMS) {
      throw conflict(`Limite de ${MAX_WORLD_ITEMS} itens por mundo atingido.`);
    }
    const before = ctx.worlds.findItem(world.id, itemId) as WorldItem | null;
    const saved = ctx.worlds.saveItem(world.id, world.ownerId, itemId, json, Date.now(), expected);
    if (!saved) throw notFound('Mundo não encontrado.');
    if (!saved.ok) {
      const current = saved.current ?? { item: null, version: 0 };
      return reply.code(409).send({ error: 'Este item mudou em outro lugar.', ...current });
    }
    hub.worldChanged(world.id, [{ id: itemId, version: saved.version, before, after: item as WorldItem }]);
    return { item, version: saved.version };
  });

  app.delete('/worlds/:id/items/:itemId', async (req, reply) => {
    const world = ownWorld(req);
    const { itemId } = parse(itemParams, req.params);
    removeItems(world, [itemId]);
    return reply.code(204).send();
  });

  /** Exclui vários itens de uma vez (ex.: pasta com todo o conteúdo). */
  app.post('/worlds/:id/items/delete', async (req) => {
    const world = ownWorld(req);
    const { ids } = parse(deleteBody, req.body);
    return { deleted: removeItems(world, ids) };
  });

  /** Exclui itens do mundo e avisa as salas (com o item de antes, para saber quem o via). */
  function removeItems(world: WorldRecord, ids: readonly string[]): number {
    const before = ids.map((id) => ({ id, item: ctx.worlds.findItem(world.id, id) as WorldItem | null }));
    const deleted = ctx.worlds.deleteItems(world.id, world.ownerId, ids);
    const changes = before.filter((b) => b.item).map((b) => ({ id: b.id, version: null, before: b.item, after: null }));
    hub.worldChanged(world.id, changes);
    return deleted;
  }
}
