/**
 * Modelo visual do card de conta. Por enquanto fixo no "padrao": a escolha saiu das Configurações.
 * Os outros modelos continuam no AccountCard/XpMeters para poderem voltar depois.
 */
export type CardStyle = "padrao" | "medalhao" | "versus" | "corrida";

const FIXED: CardStyle = "padrao";

export const useCardStyle = (): CardStyle => FIXED;
