type SeriesWork =
  | { title: string; kind: "volume"; volume: number; prequel?: true }
  | { title: string; kind: "collection"; aliases?: readonly string[] };

type VerifiedSeries = { name: string; author: string; works: readonly SeriesWork[] };

// Publisher-verified works. A title, an author and any catalog volume suffix
// must agree before we treat a record as a member of a series.
const VERIFIED_SERIES: readonly VerifiedSeries[] = [
  {
    // https://randomhousekids.com/series/MZR/the-maze-runner-series/
    name: "Maze Runner",
    author: "James Dashner",
    works: [
      { title: "The Maze Runner", kind: "volume", volume: 1 },
      { title: "The Scorch Trials", kind: "volume", volume: 2 },
      { title: "The Death Cure", kind: "volume", volume: 3 },
      { title: "The Kill Order", kind: "volume", volume: 4, prequel: true },
      { title: "The Fever Code", kind: "volume", volume: 5, prequel: true },
    ],
  },
  {
    // https://www.simonandschuster.com/series/Arc-of-a-Scythe
    name: "Arc of a Scythe",
    author: "Neal Shusterman",
    works: [
      { title: "Scythe", kind: "volume", volume: 1 },
      { title: "Thunderhead", kind: "volume", volume: 2 },
      { title: "The Toll", kind: "volume", volume: 3 },
      { title: "Gleanings", kind: "collection", aliases: ["Gleanings: Stories from the Arc of a Scythe", "Gleanings: Stories from Arc of a Scythe"] },
    ],
  },
  {
    // https://www.penguinrandomhouse.com/series/FSH/one-of-us-is-lying/
    name: "One of Us Is Lying",
    author: "Karen M. McManus",
    works: [
      { title: "One of Us Is Lying", kind: "volume", volume: 1 },
      { title: "One of Us Is Next", kind: "volume", volume: 2 },
      { title: "One of Us Is Back", kind: "volume", volume: 3 },
    ],
  },
];

function normalized(value: string): string {
  return value.normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function authorKey(value: string): string {
  // MARC catalogs may invert first and last names and append life dates.
  return normalized(value).split(" ").filter((token) => !/^\d{4}$/.test(token)).sort().join(" ");
}

export function verifiedSeriesWork(title: string, creators: readonly string[]): (SeriesWork & { series: string }) | undefined {
  if (!creators.length) return;
  const suffix = /\s*\/\s*book\s+(\d+)\.?\s*\/?\s*$/i.exec(title);
  const titleKey = normalized(suffix ? title.slice(0, suffix.index) : title);
  const series = VERIFIED_SERIES.find((entry) => creators.some((creator) => authorKey(creator) === authorKey(entry.author)));
  if (!series) return;
  const work = series.works.find((entry) => normalized(entry.title) === titleKey
    || (entry.kind === "collection" && entry.aliases?.some((alias) => normalized(alias) === titleKey)));
  if (!work || (suffix && (work.kind !== "volume" || Number(suffix[1]) !== work.volume))) return;
  return { ...work, series: series.name };
}
