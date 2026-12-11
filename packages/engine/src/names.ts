import type { Rng } from "./rng.js";

const FIRST_F = [
  "Ada", "Amira", "Ansel", "Asha", "Beatrice", "Brigid", "Camille", "Chiara", "Dalia", "Edith",
  "Elena", "Esme", "Farah", "Freya", "Greta", "Hana", "Ines", "Ione", "Juno", "Keiko",
  "Lale", "Leona", "Mara", "Mina", "Nadia", "Noor", "Olga", "Petra", "Quilla", "Rosa",
  "Sable", "Selin", "Thea", "Una", "Vera", "Willa", "Yara", "Zola", "Agnes", "Blythe",
  "Corin", "Daphne", "Elif", "Faye", "Golda", "Helen", "Iris", "June",
];

const FIRST_M = [
  "Alden", "Arun", "Basil", "Casper", "Darius", "Eli", "Felix", "Gideon", "Harun", "Idris",
  "Ivan", "Jasper", "Kenan", "Leo", "Malik", "Nico", "Omar", "Pavel", "Quentin", "Rafi",
  "Soren", "Tariq", "Umar", "Viktor", "Walter", "Yusuf", "Anton", "Bram", "Cyrus", "Denis",
  "Emile", "Farid", "Hugo", "Ivo", "Jules", "Karim", "Lars", "Mateo", "Nils", "Oscar",
  "Piotr", "Remy", "Silas", "Theo", "Vasco", "Wes", "Yan", "Zev",
];

const LAST = [
  "Adler", "Basu", "Cho", "Dalca", "Ellison", "Farouk", "Greve", "Haddad", "Ibarra", "Jensen",
  "Kade", "Larsen", "Moreau", "Nassar", "Okoye", "Pell", "Quay", "Rahman", "Sato", "Thorne",
  "Ueda", "Varga", "Ward", "Xu", "Yilmaz", "Zoric", "Ashworth", "Bellamy", "Costa", "Dreher",
  "Esposito", "Falk", "Gupta", "Holst", "Iversen", "Khoury", "Lind", "Marlow", "Novak", "Okafor",
  "Pereira", "Rossi", "Shah", "Takeda", "Vogel", "Weiss", "Abebe", "Berg", "Carr", "Dunn",
  "Eklund", "Frost", "Gallagher", "Hahn", "Ito", "Kerr", "Lang", "Mendes", "Nwosu", "Orlov",
  "Park", "Reyes", "Singh", "Tran", "Ullman", "Voss", "Walsh", "Young",
];

export function personName(rng: Rng, sex: "f" | "m"): string {
  const first = sex === "f" ? rng.pick(FIRST_F) : rng.pick(FIRST_M);
  return `${first} ${rng.pick(LAST)}`;
}

export function familyName(full: string): string {
  const parts = full.split(" ");
  return parts[parts.length - 1] || full;
}
