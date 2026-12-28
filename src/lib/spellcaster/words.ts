/** Spellcaster's words: things with an unmistakable picture, plus plain words from the spelling lists. */
import type { SpellingList } from "../spelling/lists";

export type Word = { word: string; /** 1 (cat) to 6 (concentration). */ tier: number; /** Its emoji, when it can be drawn. */ picture?: string };
export const TOP_TIER = 6;

/** Pictures people would name the same way. Blanks show the length, which settles near ties. */
const PICTURES: Record<number, string> = {
  1: "cat 🐱 dog 🐶 pig 🐷 cow 🐮 bee 🐝 ant 🐜 bat 🦇 fox 🦊 hat 🎩 sun ☀️ bus 🚌 egg 🥚 key 🔑 bed 🛏️ pie 🥧 owl 🦉 ear 👂 box 📦",
  2: "fish 🐟 frog 🐸 duck 🦆 bear 🐻 lion 🦁 bird 🐦 star ⭐ moon 🌙 tree 🌳 cake 🎂 book 📖 ball ⚽ bell 🔔 boat ⛵ fire 🔥 crab 🦀 shoe 👟 door 🚪 milk 🥛 corn 🌽 leaf 🍃 foot 🦶 drum 🥁 kite 🪁 goat 🐐 sock 🧦 gift 🎁",
  3: "apple 🍎 horse 🐴 mouse 🐭 snake 🐍 tiger 🐯 whale 🐳 sheep 🐑 pizza 🍕 grape 🍇 lemon 🍋 bread 🍞 train 🚂 clock 🕐 cloud ☁️ heart ❤️ house 🏠 truck 🚚 tooth 🦷 snail 🐌 crown 👑 shark 🦈 zebra 🦓 peach 🍑 brain 🧠 knife 🔪 chair 🪑 camel 🐫 spoon 🥄",
  4: "banana 🍌 carrot 🥕 cookie 🍪 monkey 🐵 rabbit 🐰 turtle 🐢 spider 🕷️ flower 🌸 rocket 🚀 guitar 🎸 pencil ✏️ cheese 🧀 cherry 🍒 anchor ⚓ castle 🏰 camera 📷 candle 🕯️ dragon 🐉 ladder 🪜 parrot 🦜 rainbow 🌈 unicorn 🦄 penguin 🐧 octopus 🐙 giraffe 🦒 balloon 🎈 scissors ✂️ mermaid 🧜‍♀️ popcorn 🍿 volcano 🌋",
  5: "elephant 🐘 dinosaur 🦕 butterfly 🦋 pineapple 🍍 mushroom 🍄 umbrella ☂️ sandwich 🥪 snowman ⛄ broccoli 🥦 kangaroo 🦘 crocodile 🐊 hedgehog 🦔 telescope 🔭 snowflake ❄️ trophy 🏆 tornado 🌪️ squirrel 🐿️ astronaut 🧑‍🚀 lightning ⚡ avocado 🥑 compass 🧭 tractor 🚜 helicopter 🚁 watermelon 🍉 strawberry 🍓 microscope 🔬 skateboard 🛹 motorcycle 🏍️",
};

export const PICTURE_WORDS: Word[] = Object.entries(PICTURES).flatMap(([tier, text]) => {
  const parts = text.split(" ");
  return Array.from({ length: parts.length / 2 }, (_, i) => ({ word: parts[i * 2], picture: parts[i * 2 + 1], tier: Number(tier) }));
});
const pictures = new Map(PICTURE_WORDS.map((w) => [w.word, w]));

/** One way to compare what's typed with what's wanted: case, spacing and curly quotes don't matter. */
export const normalize = (text: string) => text.trim().toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, " ");
export const isLetter = (char: string) => /\p{L}/u.test(char);

/** Words from the built-in lists, sorted by school grade. */
export function plainWords(lists: readonly SpellingList[]): Word[] {
  const found = new Map<string, Word>();
  for (const list of lists) for (const { word } of list.words) {
    if (!/^[a-z]{2,}$/.test(word) || pictures.has(word) || found.has(word)) continue;
    const grade = Math.min(TOP_TIER, Math.max(1, list.grade ?? 3));
    found.set(word, { word, tier: grade === 1 && word.length > 3 ? 2 : grade });
  }
  return [...found.values()];
}

/** One list's words, for practicing just those. Pictures come along where there are some. */
export function listWords(list: SpellingList): Word[] {
  const words = [...new Set(list.words.map((w) => normalize(w.word)).filter((w) => [...w].some(isLetter) && w.length <= 24))];
  return words.map((word) => ({ word, tier: 1, picture: pictures.get(word)?.picture }));
}

const IRREGULAR: Record<string, string> = {
  mouse: "mice", sheep: "sheep", fish: "fish", foot: "feet", tooth: "teeth", leaf: "leaves", knife: "knives", snowman: "snowmen",
};
/** Things that don't come in twos ("two breads"), so they never show up as a crowd. */
const NO_PLURAL = new Set(["milk", "corn", "bread", "cheese", "popcorn", "broccoli", "lightning", "fire", "sun", "moon", "scissors"]);

export function pluralOf(word: string): string | null {
  if (!pictures.has(word) || NO_PLURAL.has(word)) return null;
  if (IRREGULAR[word]) return IRREGULAR[word];
  if (/(s|x|z|ch|sh)$/.test(word)) return `${word}es`;
  if (/[^aeiou]y$/.test(word)) return `${word.slice(0, -1)}ies`;
  return `${word}s`;
}

/** A plural that follows the wrong rule, like "foxs" or "mouses". */
export function isWrongPlural(text: string, word: string): boolean {
  const right = pluralOf(word);
  if (!right || text === right) return false;
  return [`${word}s`, `${word}es`, word.replace(/y$/, "ies"), word.replace(/fe?$/, "ves"), `${right}s`].some((form) => form !== word && form === text);
}
