export type BranchAppearance = {
  branchName: string;
  avatarSrc: string;
  avatarAlt: string;
  coverSrc: string;
};

/** Public assets; missing branch images fall back to the default entry. */
export const branchAppearances = {
  lobatos: {
    branchName: "Rama Lobatos",
    avatarSrc: "/images/logo_lobatos.jpg",
    avatarAlt: "Logo de Rama Lobatos",
    coverSrc: "/images/banner_lobatos.jpg",
  },
  golondrinas: {
    branchName: "Rama Golondrinas",
    avatarSrc: "/images/logo_golondrinas.png",
    avatarAlt: "Logo de Rama Golondrinas",
    coverSrc: "/images/banner_golondrinas.jpg",
  },
  pioneros: {
    branchName: "Rama Pioneros",
    avatarSrc: "/images/scout.jpg",
    avatarAlt: "Logo scout predeterminado para Rama Pioneros",
    coverSrc: "/images/default-bg.jpg",
  },
  default: {
    branchName: "Rama",
    avatarSrc: "/images/scout.jpg",
    avatarAlt: "Logo de Rama",
    coverSrc: "/images/default-bg.jpg",
  },
} satisfies Record<string, BranchAppearance>;

export function getBranchAppearance(name: string): BranchAppearance {
  const key = name.trim().toLocaleLowerCase("es");
  if (Object.hasOwn(branchAppearances, key)) {
    return branchAppearances[key as keyof typeof branchAppearances];
  }
  return {
    ...branchAppearances.default,
    branchName: name.trim()
      ? `Rama ${name.trim()}`
      : branchAppearances.default.branchName,
  };
}
