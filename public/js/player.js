// The day-in-the-life player, unchanged from the prototype: five timed scenes, segment bar, play/pause.
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let day = [], scene = 0, timer = null, playing = true, prog = 0;

export function load(scenes) {
  day = scenes || [];
  $("segs").innerHTML = day.map((d, i) => `<button class="seg" data-i="${i}" aria-label="Go to ${esc(d.time)}"><i></i></button>`).join("");
  playing = true;
  $("play").innerHTML = "&#10074;&#10074;";
  if (day.length) go(0);
}

// Placeholder while the scenes load.
export function loading(message) {
  stop();
  day = [];
  $("segs").innerHTML = "";
  $("clock").textContent = "";
  $("stitle").textContent = message;
  $("stext").textContent = "";
}

export function stop() { clearInterval(timer); }

function go(i) {
  scene = i; prog = 0;
  const d = day[i];
  $("clock").textContent = d.time; $("stitle").textContent = d.title; $("stext").textContent = d.text;
  paint(); restart();
}

function paint() {
  const segs = document.querySelectorAll(".seg");
  for (let k = 0; k < segs.length; k++) {
    segs[k].classList.toggle("done", k < scene);
    segs[k].firstChild.style.width = k === scene ? prog + "%" : "";
  }
}

function restart() {
  clearInterval(timer);
  if (!playing) return;
  timer = setInterval(() => {
    prog += 2;
    if (prog >= 100) {
      if (scene < day.length - 1) { go(scene + 1); return; }
      playing = false; clearInterval(timer); $("play").innerHTML = "&#9654;"; prog = 100;
    }
    paint();
  }, 90);
}

$("segs").addEventListener("click", (e) => {
  const b = e.target.closest(".seg");
  if (b) { playing = true; $("play").innerHTML = "&#10074;&#10074;"; go(+b.dataset.i); }
});
$("play").addEventListener("click", () => {
  if (!day.length) return;
  if (prog >= 100 && scene === day.length - 1) { playing = true; $("play").innerHTML = "&#10074;&#10074;"; go(0); return; }
  playing = !playing; $("play").innerHTML = playing ? "&#10074;&#10074;" : "&#9654;"; restart();
});
