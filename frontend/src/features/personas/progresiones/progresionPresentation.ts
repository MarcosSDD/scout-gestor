export const progressionTypeLabels = {
  INICIO_CICLO: "Inicio de ciclo",
  DURANTE_CICLO: "Durante el ciclo",
  FINAL_CICLO: "Final de ciclo",
};

export function progressionId(value?: string) {
  return Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;
}
