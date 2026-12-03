import type { FastifyBaseLogger } from 'fastify';

/**
 * Eventos de segurança (BACKEND_SECURITY.md §12), registrados no log do Fastify (pino) com o
 * campo `security`, para filtrar e alertar. Nunca levam senha, token, id de sessão, código de
 * convite nem e-mail em claro: a conta aparece pelo id, o e-mail tentado só como `emailRef` e o
 * login tentado (e-mail ou nome) só como `loginRef` (HMAC truncado, que permite correlacionar
 * tentativas sem guardar o valor).
 */
export type SecurityEvent =
  | 'conta.criada'
  | 'convite.usado'
  | 'login.ok'
  | 'login.falha'
  | 'login.bloqueado'
  | 'sessao.encerrada'
  | 'sessoes.encerradas'
  | 'senha.trocada'
  | 'senha.recuperacao_pedida'
  | 'senha.recuperacao_sem_email'
  | 'senha.redefinida'
  | 'senha.criada'
  | 'senha.redefinida_por_link'
  | 'conta.excluida'
  | 'permissao.negada'
  | 'limite.atingido'
  | 'upload.recusado'
  | 'mesa.importada'
  | 'ws.recusado'
  | 'ws.mensagem_invalida'
  | 'ws.comando_negado'
  | 'ws.expulso_da_sessao';

/** Eventos esperados no uso normal (nível info); os demais são suspeitos ou recusas (warn). */
const ROUTINE: ReadonlySet<SecurityEvent> = new Set(['conta.criada', 'convite.usado', 'login.ok', 'sessao.encerrada', 'sessoes.encerradas', 'senha.trocada', 'senha.recuperacao_pedida', 'senha.redefinida', 'senha.criada', 'senha.redefinida_por_link', 'conta.excluida', 'ws.expulso_da_sessao']);

export function audit(log: FastifyBaseLogger, event: SecurityEvent, data: Record<string, unknown> = {}): void {
  const entry = { security: event, ...data };
  if (ROUTINE.has(event)) log.info(entry, `segurança: ${event}`);
  else log.warn(entry, `segurança: ${event}`);
}
