const sources = {
  seamless: {
    description: "One person talks about wanting to ride a horse. The synchronized views keep both faces visible as the partner begins to reply.",
    credit: "Vasu Agrawal et al., ",
    sourceName: "Seamless Interaction",
    sourceUrl: "https://github.com/facebookresearch/seamless_interaction",
    detail: " (2025). Two cropped, synchronized views (00:01.4–00:11.4), with the original microphones mixed. ",
    license: true
  },
  vico: {
    description: "The split-screen interview shows the speaker’s mouth movements alongside a smile forming on the listener’s face.",
    credit: "",
    sourceName: "ViCo — Conversational Head Generation Challenge",
    sourceUrl: "https://vico-challenge.github.io/",
    detail: " (ACM Multimedia 2022), dataset example cte53x3i02lo."
  },
  realtalk: {
    description: "This silent montage brings together close-ups from unscripted conversations. The adjacent faces show the range of expressions captured across different exchanges.",
    credit: "Scott Geng et al., ",
    sourceName: "RealTalk",
    sourceUrl: "https://realtalk.cs.columbia.edu/",
    detail: ", Columbia University. Original footage from The Skin Deep."
  }
};
const player = document.getElementById("player");
const title = document.getElementById("clip-title");
const description = document.getElementById("description");
const credit = document.getElementById("credit");
const file = document.getElementById("file");
const notice = document.getElementById("playback-note");
const choices = [...document.querySelectorAll(".choice")];

function sourceLink(label, url) {
  const link = document.createElement("a");
  link.textContent = label;
  link.href = url;
  return link;
}

function selectClip(id, updateLocation) {
  const choice = choices.find(element => element.dataset.id === id);
  if (!choice) return;
  const clip = sources[id];
  const url = choice.href;
  if (player.querySelector("source").src !== url) {
    player.pause();
    player.poster = choice.querySelector("img").src;
    player.querySelector("source").src = url;
    player.querySelector("a").href = url;
    player.load();
  }
  notice.hidden = true;
  title.textContent = choice.querySelector("strong").textContent;
  description.textContent = clip.description;
  credit.replaceChildren("Source: ", clip.credit, sourceLink(clip.sourceName, clip.sourceUrl), clip.detail);
  if (clip.license) {
    const base = "https://dl.fbaipublicfiles.com/seamless_interaction/naturalistic/dev/video/V01_S0158_I00000127_";
    credit.append(sourceLink("CC BY-NC 4.0", "https://creativecommons.org/licenses/by-nc/4.0/"), ". Original views: ",
      sourceLink("P1289", base + "P1289.mp4"), " · ", sourceLink("P1290", base + "P1290.mp4"), ".");
  }
  file.href = url;
  for (const item of choices) {
    item.classList.toggle("active", item === choice);
    if (item === choice) item.setAttribute("aria-current", "true");
    else item.removeAttribute("aria-current");
  }
  if (updateLocation && location.hash !== "#" + id)
    history.replaceState(null, "", "#" + id);
}

for (const choice of choices) {
  choice.addEventListener("click", event => {
    if (event.button !== 0 || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    selectClip(choice.dataset.id, true);
  });
}
function applyLocation() {
  const id = location.hash.slice(1);
  selectClip(Object.hasOwn(sources, id) ? id : "seamless", false);
}
player.addEventListener("error", () => { notice.hidden = false; });
player.querySelector("source").addEventListener("error", () => { notice.hidden = false; });
window.addEventListener("hashchange", applyLocation);
applyLocation();
