import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ServerAccountService } from '../services/server-account.service';

/**
 * O app é só por convite: sem uma conta do servidor, tudo leva à página de entrada.
 *
 * Servidor fora do ar: as páginas com conta abrem e mostram o aviso "Sem conexão com o servidor"
 * (com "Tentar de novo"), em vez de mandar para a entrada. Estas proteções só organizam a tela:
 * quem decide o que cada conta pode fazer é o servidor.
 */
export const accountGuard: CanActivateFn = async () => {
  const account = inject(ServerAccountService);
  const router = inject(Router);
  await account.ensureChecked();
  return account.user() || account.error() ? true : router.createUrlTree(['/entrar']);
};

/** Páginas do dono do app: o convidado (e quem está sem conexão com o servidor) vai para Minhas mesas. */
export const ownerGuard: CanActivateFn = async () => {
  const account = inject(ServerAccountService);
  const router = inject(Router);
  await account.ensureChecked();
  if (account.isOwner()) return true;
  return router.createUrlTree([account.user() || account.error() ? '/mesas' : '/entrar']);
};
