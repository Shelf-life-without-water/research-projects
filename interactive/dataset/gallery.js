const sources = {
  seamless: {
    description: "One person talks about wanting to ride a horse. The synchronized views keep both faces visible as the partner begins to reply."
  },
  vico: {
    description: "The split-screen interview shows the speaker’s mouth movements alongside a smile forming on the listener’s face."
  },
  realtalk: {
    description: "This silent montage brings together close-ups from unscripted conversations. The adjacent faces show the range of expressions captured across different exchanges."
  }
};
const player = document.getElementById("player");
const title = document.getElementById("clip-title");
const description = document.getElementById("description");
const seamlessDetails = document.getElementById("credit");
const file = document.getElementById("file");
const notice = document.getElementById("playback-note");
const choices = [...document.querySelectorAll(".choice")];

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
  seamlessDetails.hidden = id !== "seamless";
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
