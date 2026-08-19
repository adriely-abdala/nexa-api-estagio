/**
 * Senha que o seed atribui aos 3 usuários iniciais. Fica aqui pra que o
 * endpoint de troca possa recusá-la explicitamente como nova senha — sem isso
 * dá pra "trocar" a senha temporária por ela mesma e limpar a flag à toa.
 */
export const SENHA_PADRAO_SEED = "troque-esta-senha";

/** Tamanho mínimo exigido de qualquer senha escolhida pelo próprio usuário. */
export const TAMANHO_MINIMO_SENHA = 8;
