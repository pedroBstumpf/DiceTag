/** Conta do servidor, só com os dados públicos (o que a interface conhece). */
export interface User {
  id: string;
  name: string;
  email: string;
  /** O dono do app ou um convidado. */
  kind?: 'owner' | 'guest';
  createdAt: number;
  /** Conta do servidor com senha? (convidados antigos podem não ter: o menu oferece "Criar senha") */
  hasPassword?: boolean;
}