import { window } from "herdr";

// How the list and the review dialog name and read a ⇧ letter key.
export const mac = () => window()?.platform === "macos";
export const shift = () => (mac() ? "⇧" : "Shift+");
export const shifted = (e, letter) => e.modifiers.shift && !e.modifiers.platform && !e.modifiers.control && !e.modifiers.alt && e.key.toLowerCase() === letter;
