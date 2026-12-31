// The R packages of this lab. On the lab server, tools/setup.py has put them into a folder, with a list. The online version
// has none of its own: there they come from R's public server for browsers, which has 24,000 and lists them all.

const FOLDER = "/runtimes/rpackages/";

/** Packages that are no use in a browser, and what to say about them. The public server has some of them, as others need them. */
export const R_INSTEAD = {
  __proto__: null,
  keras: "too big to run in a browser. For neural networks, use nnet or neuralnet", tensorflow: "too big to run in a browser. For neural networks, use nnet or neuralnet",
  torch: "too big to run in a browser. For neural networks, use nnet or neuralnet", xlsx: "written in Java, which R cannot use in a browser. For Excel files, use readxl and writexl",
  rJava: "not available, as R cannot use Java in a browser", RWeka: "written in Java, which R cannot use in a browser. For decision trees, use rpart or party",
  xgboost: "made for several processor cores at once, which R in a browser cannot use. For boosting, use gbm or ada",
  ranger: "made for several processor cores at once, which R in a browser cannot use. Use randomForest",
  C50: "faulty in its version for browsers. For decision trees, use rpart or party", Cubist: "faulty in its version for browsers. Use rpart or party",
  shiny: "for web pages with a server of their own, which a lab in the browser does not have", plotly: "for charts on web pages, which the output here cannot show. Use ggplot2",
};

let list = null;

/** -> { from: where the files are, far: whether that is the public server, packages: { name: [version, [what it needs]] } } */
export const rPackages = () => (list ||= load().catch((e) => { list = null; throw e; }));

async function load() {
  const l = await (await fetch(`${FOLDER}list.json`, { cache: "no-cache" })).json();
  if (!l.from) return ready(l);
  const r = await fetch(`${l.from}PACKAGES.gz`);
  return ready(l, await new Response(r.body.pipeThrough(new DecompressionStream("gzip"))).text());
}

/** The same at once, for R while it waits */
export function rPackagesNow() {
  const get = (url) => {
    const x = new XMLHttpRequest();
    x.open("GET", url, false);
    x.send();
    return x.responseText;
  };
  const l = JSON.parse(get(`${FOLDER}list.json`));
  return ready(l, l.from && get(`${l.from}PACKAGES`));
}

function ready({ from, packages }, text) {
  if (text) packages = read(text);
  return { from: new URL(from || FOLDER, location.href).href, far: !!from, packages: { __proto__: null, ...packages } };
}

/** The public server's own list */
function read(text) {
  const packages = {};
  for (const entry of text.split(/\n\n+/)) {
    const f = {};
    for (const [, key, value] of entry.matchAll(/^(Package|Version|Depends|Imports): *(.*(?:\n[ \t].*)*)/gm)) f[key] = value;
    if (!f.Package) continue;
    const needs = `${f.Depends || ""},${f.Imports || ""}`.matchAll(/([A-Za-z][\w.]*)\s*(?:\([^)]*\))?\s*(?:,|$)/g);
    packages[f.Package] = [f.Version, [...needs].map((m) => m[1])];
  }
  return packages;
}
