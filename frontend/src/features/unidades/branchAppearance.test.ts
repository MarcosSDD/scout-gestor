import { branchAppearances, getBranchAppearance } from "./branchAppearance";

describe("branchAppearance", () => {
  it.each(["lobatos", "golondrinas", "pioneros"] as const)(
    "resolves %s ignoring case and surrounding spaces", (branch) => {
      expect(getBranchAppearance(` ${branch.toUpperCase()} `)).toEqual(branchAppearances[branch]);
    },
  );

  it("uses default images without losing an unknown branch name", () => {
    expect(getBranchAppearance("Tropa")).toEqual({
      ...branchAppearances.default, branchName: "Rama Tropa",
    });
    expect(getBranchAppearance(" ")).toEqual(branchAppearances.default);
    expect(getBranchAppearance("constructor").avatarSrc).toBe(branchAppearances.default.avatarSrc);
  });
});
