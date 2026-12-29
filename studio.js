const $ = selector => document.querySelector(selector);
let projects = window.PORTFOLIO_ADMIN_CATALOG;
for (const [model, data] of Object.entries(window.PORTFOLIO_OVERRIDES)) {
  if (model === "_order") continue;
  const existing = projects.find(p => p.model === model);
  if (existing) Object.assign(existing, data);
  else projects.push({ model, ...data });
}

const rank = new Map((window.PORTFOLIO_OVERRIDES._order || []).map((id, i) => [id, i]));
projects.sort((a, b) => (rank.get(a.model) ?? Infinity) - (rank.get(b.model) ?? Infinity));

const wrap = (n, length = projects.length) => ((n % length) + length) % length;
const number = n => String(n).padStart(2, "0");
const hash = i => "#project/" + projects[i].model;
const cover = $("#cover img");
const photo = $("#photo img");
const dialog = $("#zoom");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const compact = matchMedia("(max-width: 700px), (max-aspect-ratio: 4/5)");
let page, current = 0, frame = 0, moving = false, curl;
let lastWheel = -Infinity, lastFocus;
history.scrollRestoration = "manual";

function element(tag, parent, text, className) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

function choice(parent, label, handler, text) {
  const button = element("button", parent, text);
  button.setAttribute("aria-label", label);
  button.onclick = handler;
  return button;
}

function activate(parent, active) {
  [...parent.children].forEach((item, i) => {
    item.classList.toggle("active", i === active);
    item.setAttribute("aria-pressed", i === active);
  });
}

function reveal(targets, direction = 1) {
  if (!reduced.matches) gsap.fromTo(targets, { yPercent: 75 * direction, opacity: 0 },
    { yPercent: 0, opacity: 1, duration: .53, stagger: .055, ease: "power3.out", overwrite: true, clearProps: "transform,opacity" });
}

function fitTitle() {
  const bounds = cover.getBoundingClientRect();
  const title = $("#headline");
  const label = title.querySelector("h1");
  const mobile = compact.matches;
  const x = bounds.right - Math.min(bounds.width * .065, 34);
  title.style.setProperty("--title-x", x + "px");
  const max = mobile ? innerWidth * .39 : innerWidth * .955 - x;
  const measured = document.createElement("canvas").getContext("2d");
  measured.font = "bold 100px Arial";
  const letters = measured.measureText(label.textContent).width - 2 * label.textContent.length;
  const size = Math.min(max * 100 / letters, innerWidth * .155, innerHeight * .235);
  title.style.setProperty("--type", size + "px");
}

const catalogue = projects;
const finePointer = matchMedia("(hover:hover) and (pointer:fine)");
const groupButton = $("#group-button");
const groupMenu = $("#group-menu");
const preview = $("#preview");
let covers, group = "全部作品";

function category(p) {
  if (/磁吸/.test(p.description)) return "磁吸电源";
  if (/话务|通话|挂耳式/.test(p.description)) return "通话耳机";
  if (/耳机|耳塞|音箱/.test(p.description)) return "影音耳机";
  if (/电源|充电|电池/.test(p.description)) return "移动电源";
  return "其他";
}

const groups = new Map([[group, catalogue]]);
for (const name of ["移动电源", "磁吸电源", "影音耳机", "通话耳机", "其他"]) {
  const subset = catalogue.filter(p => category(p) === name);
  if (subset.length) groups.set(name, subset);
}

function toggleMenu(open) {
  groupMenu.hidden = !open;
  groupButton.setAttribute("aria-expanded", open);
}
groupButton.onclick = () => toggleMenu(groupMenu.hidden);
document.addEventListener("pointerdown", e => {
  if (!groupMenu.hidden && !e.target.closest(".collection")) toggleMenu(false);
});
$(".collection").addEventListener("focusout", e => {
  if (!e.currentTarget.contains(e.relatedTarget)) toggleMenu(false);
});

function showPreview(link, p) {
  if (page !== "index" || !finePointer.matches || compact.matches) return;
  const rect = link.getBoundingClientRect();
  preview.src = p.cover;
  preview.hidden = false;
  const half = Math.min(innerHeight * .215, innerWidth * .12);
  const top = Math.max($(".index-top").getBoundingClientRect().bottom + 18, 105);
  const y = Math.min(innerHeight - half - 12, Math.max(top + half, rect.top + rect.height/2));
  preview.style.top = y + "px";
  gsap.set(preview, {yPercent:-50, y:0});
  if (!reduced.matches) gsap.fromTo(preview, {scale:.92, opacity:.45},
    {scale:1, opacity:1, duration:.36, ease:"power3.out", overwrite:true});
}

function fillGroup(name) {
  const previous = projects[current];
  group = name;
  projects = groups.get(name);
  current = Math.max(0, projects.indexOf(previous));
  groupButton.textContent = name;
  for (const parent of [groupMenu,$("#filters")]) activate(parent, [...groups.keys()].indexOf(name));
  $("#index sup").textContent = number(projects.length);
  $("#total").textContent = "/" + number(projects.length);
  $("#marks").replaceChildren();
  $("#rows").replaceChildren();
  preview.hidden = true;
  covers = projects.map((p,i) => {
    const im = new Image();
    im.alt = p.model + " " + p.description;
    const mark = choice($("#marks"), im.alt, () => select(i));
    mark.dataset.model = p.model;
    const link = element("a", $("#rows"), "", "row");
    link.href = hash(i);
    element("small", link, "PR." + number(i+1), "mono");
    element("b", link, p.model);
    element("span", link, p.description);
    element("small", link, p.year, "mono");
    element("i", link, "↗");
    link.onmouseenter = () => showPreview(link, p);
    link.onfocus = () => { if (link.matches(":focus-visible")) showPreview(link,p); };
    link.onmouseleave = link.onblur = () => preview.hidden = true;
    return im;
  });
}

for (const [name, list] of groups) {
  for (const parent of [groupMenu,$("#filters")]) {
    const b = choice(parent, name + "，" + list.length + " 个项目", () => {
      if (parent === groupMenu) {
        groupButton.focus({preventScroll:true});
        toggleMenu(false);
      }
      if (name === group || moving) return;
      finishIntro();
      stopOrbit();
      fillGroup(name);
      $("#index").scrollTop = 0;
      if (page === "work") {
        setHome(current);
        if (!reduced.matches) {
          modelReveal($("#headline h1"));
          gsap.fromTo(cover, {clipPath:"inset(100% 0 0)"}, {clipPath:"inset(0% 0 0)", duration:.62, ease:"power3.inOut", clearProps:"clipPath", overwrite:true});
        }
      } else revealRows();
    }, name);
    element("small", b, number(list.length), "mono");
  }
}
fillGroup(group);
const years = catalogue.map(p => p.year).filter(Boolean).sort();
$("#years").textContent = years.length ? years[0] + " — " + years.at(-1) : "";

function revealRows() {
  if (reduced.matches) return;
  const visible = [...$("#rows").children].filter(link => {
    const rect = link.getBoundingClientRect();
    return rect.bottom > 0 && rect.top < innerHeight;
  });
  if (visible.length) gsap.fromTo(visible, {opacity:0, y:20},
    {opacity:1, y:0, duration:.51, stagger:.04, ease:"power3.out", clearProps:"transform,opacity", overwrite:true});
}

function preload(i) {
  if (!covers[i].src) covers[i].src = projects[i].cover;
  return covers[i];
}

function displayPoster(i) {
  if (cover.src !== preload(i).src) cover.src = covers[i].src;
  $("#headline h1").textContent = projects[i].model;
  fitTitle();
}

function setHome(i) {
  current = i;
  const project = projects[i];
  cover.alt = covers[i].alt;
  $("#cover").href = $("#headline").href = hash(i);
  $("#seq").textContent = number(i+1);
  $(".description").textContent = project.description;
  $(".year").textContent = project.year;
  activate($("#marks"), i);
  displayPoster(i);
  preload(wrap(i-1));
  preload(wrap(i+1));
}

function box(image) {
  // Use the actual contained image rectangle, including custom wide covers.
  const rect = image.getBoundingClientRect();
  const scale = Math.min(rect.width/image.naturalWidth, rect.height/image.naturalHeight);
  const width = image.naturalWidth*scale, height = image.naturalHeight*scale;
  return { x: rect.x+(rect.width-width)/2, y: rect.y+(rect.height-height)/2, width, height };
}

let transfer;
function finishTransfer() {
  if (!transfer) return;
  transfer.animation?.kill();
  transfer.layer.remove();
  transfer.target.style.visibility = "";
  transfer = null;
  moving = false;
}

// Keep the outgoing artwork in place while the new page measures its image.
// The poster and the listing often have different aspect ratios.
async function movePoster(before, src, target) {
  const layer = element("div", document.body, "", "handoff");
  const image = element("img", layer);
  layer.setAttribute("aria-hidden", "true");
  image.alt = "";
  image.src = src;
  gsap.set(layer, {left:before.x, top:before.y, width:before.width, height:before.height});
  target.style.visibility = "hidden";
  moving = true;
  const trip = transfer = {layer, target};
  if (!target.naturalWidth) {
    await Promise.race([target.decode().catch(()=>{}), new Promise(resolve => setTimeout(resolve,400))]);
  }
  if (trip !== transfer) return;
  if (!target.naturalWidth) return finishTransfer();
  const to = box(target);
  const duration = compact.matches ? .52 : .77;
  const tl = trip.animation = gsap.timeline({ onComplete:finishTransfer });
  tl.to(layer, {x:to.x-before.x, y:to.y-before.y, width:to.width, height:to.height, duration, ease:"power3.inOut"});
  if (src !== target.src) {
    const incoming = element("img", layer);
    incoming.alt = "";
    incoming.src = target.src;
    tl.fromTo(incoming, {clipPath:"inset(100% 0 0)"}, {clipPath:"inset(0% 0 0)", duration:duration*.79, ease:"power2.inOut"}, duration*.2);
  }
}

function modelReveal(model, defer = false) {
  const name = model.textContent;
  model.textContent = "";
  const chars = Array.from(name, char => element("span", model, char));
  gsap.set(chars, {display:"inline-block"});
  return gsap.fromTo(chars, {yPercent:108}, {
    immediateRender:!defer,
    yPercent:0, duration:.8, stagger:{amount:.13},
    ease: t => 1 - (1 - t) ** 3 * (1 + 3 * t)
  });
}

// Freeze each headline at its own measured size before moving it with its poster.
function titleLayer() {
  const mask = $("#headline .mask");
  const rect = mask.getBoundingClientRect();
  const layer = mask.cloneNode(true);
  layer.classList.add("orbit-label");
  layer.setAttribute("aria-hidden", "true");
  Object.assign(layer.style, {
    left: rect.x + "px", top: rect.y + "px", width: rect.width + "px",
    fontSize: getComputedStyle(mask).fontSize
  });
  $("#work").append(layer);
  return layer;
}

// Positions are measured in projects, including across the last / first seam.
let orbit;
function beginOrbit() {
  resetPointer();
  if (orbit) return orbit;
  // Let the opening crop expand into the first turn, even on an early scroll.
  if (intro) {
    intro.timeScale(Math.max(1, (intro.duration() - intro.time()) / .23));
  } else {
    gsap.killTweensOf("#headline h1, .subtitle");
    gsap.set("#headline h1, .subtitle", {clearProps:"transform,opacity"});
  }
  const small = compact.matches;
  curl ??= createCurl($("#motion"));
  const track = {
    x: current, goal: current, speed: 0, last: performance.now(), idle: 0,
    frames: new Map(), caption: $(".subtitle"), small
  };
  orbit = track;
  track.raf = requestAnimationFrame(advanceOrbit);
  return track;
}

function stopOrbit() {
  if (!orbit) return;
  cancelAnimationFrame(orbit.raf);
  orbit.frames.forEach(layer => layer.dispose());
  orbit.caption.style.opacity = "";
  $("#work").classList.remove("rolling");
  curl.hide();
  orbit = null;
}

function makeLayer(i, side) {
  const image = preload(i);
  // Measure each model's actual image ratio and type size once on entry.
  displayPoster(i);
  const rect = box(cover);
  const label = titleLayer();
  const { small } = orbit;
  const reveal = small || i !== current ? modelReveal(label.querySelector("h1")).pause() : null;
  const layer = curl.sheet(image, rect, rect, 0, { label: small ? null : label });
  return {
    draw(offset) {
      layer.draw(Math.abs(offset), Math.sign(offset));
      // Scrub the opening stagger with the incoming cover, even on reversal.
      if (reveal) {
        // On narrow screens the title stays below the cover, so wait for it to clear.
        const remaining = small ? Math.abs(offset) * 10 : offset * side * 2;
        reveal.progress(1 - Math.sqrt(Math.max(0, Math.min(1, remaining))));
      }
    },
    dispose() {
      reveal?.kill();
      label.remove();
      layer.dispose();
    }
  };
}

function paintOrbit(position) {
  const left = Math.floor(position);
  const nearest = wrap(Math.round(position));
  const { frames, caption } = orbit;
  const slots = [left, left+1];
  const images = slots.map(slot => preload(wrap(slot)));
  if (images.some(im => !im.complete)) return false;
  if (images.some(im => !im.naturalWidth)) {
    stopOrbit();
    setHome(nearest);
    return false;
  }
  if (!frames.size) {
    curl.start();
    $("#work").classList.add("rolling");
  }
  for (const [slot, layer] of frames) {
    if (!slots.includes(slot)) {
      layer.dispose();
      frames.delete(slot);
    }
  }
  let changed = false;
  for (const slot of slots) {
    if (frames.has(slot)) continue;
    frames.set(slot, makeLayer(wrap(slot), Math.sign(slot - position)));
    changed = true;
  }
  if (nearest !== current) setHome(nearest);
  else if (changed) displayPoster(current);
  curl.clear();
  for (const slot of slots) frames.get(slot).draw(slot - position);
  // Keep the description quiet during a fast pass through a project.
  const distance = Math.abs(position - Math.round(position));
  const fade = Math.min(1, distance * 28 + Math.abs(orbit.speed) * .48);
  caption.style.opacity = 1 - fade * fade * (3 - 2 * fade);
  return true;
}

function advanceOrbit(time) {
  const track = orbit;
  const dt = Math.min(.05, Math.max(0, time - track.last) / 1000);
  track.last = time;
  if (intro) {
    track.raf = requestAnimationFrame(advanceOrbit);
    return;
  }
  if (track.idle && time >= track.idle) {
    track.goal = Math.round(track.goal);
    track.idle = 0;
  }
  // Exact critically damped spring step. New wheel deltas change the destination
  // without restarting an easing curve or losing velocity at integer positions.
  const error = track.x - track.goal;
  const rate = track.small ? 9 : 7.5;
  const decay = Math.exp(-rate * dt);
  const slope = track.speed + rate * error;
  const x = track.goal + (error + slope * dt) * decay;
  const speed = (track.speed - rate * slope * dt) * decay;
  if (!track.idle && Math.abs(track.goal - x) < .0015 && Math.abs(speed) < .02) {
    stopOrbit();
    setHome(wrap(track.goal));
    return;
  }
  if (paintOrbit(x)) {
    track.speed = speed;
    track.x = x;
  }
  if (orbit) track.raf = requestAnimationFrame(advanceOrbit);
}

function select(i) {
  if (page !== "work" || moving) return;
  if (reduced.matches) return setHome(i);
  if (!orbit && i === current) return;
  const track = beginOrbit();
  track.goal = i + Math.round((track.x - i) / projects.length) * projects.length;
  track.idle = 0;
}

function move(d) {
  if (page !== "work" || moving) return;
  if (reduced.matches) return setHome(wrap(current+d));
  const track = beginOrbit();
  track.goal = Math.round(track.goal) + d;
  track.idle = 0;
}
$("#prev").onclick = () => move(-1);
$("#next").onclick = () => move(1);
window.addEventListener("wheel", e => {
  if (e.ctrlKey || moving || page !== "work" || !groupMenu.hidden) return;
  e.preventDefault();
  const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
  const pixels = raw * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? innerHeight : 1);
  if (!pixels) return;
  const now = performance.now();
  if (reduced.matches) {
    if (now - lastWheel > 180) move(Math.sign(pixels));
    lastWheel = now;
    return;
  }
  const track = beginOrbit();
  const dir = Math.sign(pixels);
  if ((track.goal - track.x) * dir < 0) {
    track.goal = track.x;
    track.speed *= .22;
  }
  // Bound the outstanding travel, so a fling doesn't queue a string of animations.
  const distance = Math.abs(pixels) / 160;
  const lead = (track.goal - track.x) * dir;
  track.goal = track.x + dir * Math.min(1.15, lead + distance);
  track.idle = now + 135;
}, { passive: false });

function enableSwipe(target, onSwipe, vertical = false) {
  let start, dragged;
  target.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0) return;
    dragged = false;
    if (e.target.closest(".collection")) return;
    if (e.pointerType === "mouse" && e.target.closest(".poster, .module")) {
      e.target.setPointerCapture(e.pointerId);
    }
    start = [e.clientX, e.clientY];
  });
  target.addEventListener("pointermove", e => {
    if (start && e.isPrimary && Math.hypot(e.clientX-start[0], e.clientY-start[1]) > 8) dragged = true;
  });
  target.addEventListener("pointercancel", () => start = null);
  target.addEventListener("pointerup", e => {
    if (!start || !e.isPrimary) return;
    const dx = e.clientX - start[0], dy = e.clientY - start[1];
    start = null;
    dragged ||= Math.hypot(dx, dy) > 8;
    const horizontal = Math.abs(dx) >= Math.abs(dy);
    if (!horizontal && !vertical) return;
    const value = horizontal ? dx : dy;
    if (Math.abs(value) > 34) onSwipe(-Math.sign(value));
  });
  target.addEventListener("click", e => {
    if (dragged && e.detail) {
      e.preventDefault();
      e.stopPropagation();
    }
  }, true);
}
enableSwipe($("#work"), move, true);
enableSwipe($("#photo"), d => showFrame(frame+d));

function zoom(img) {
  resetPointer();
  dialog.classList.toggle("main-photo", img === photo);
  const full = $("#zoom img");
  full.src = img.src;
  full.alt = img.alt;
  full.classList.toggle("wide", img.naturalWidth > img.naturalHeight);
  if (!dialog.open) dialog.showModal();
  dialog.scrollLeft = 0;
}
dialog.onclick = () => dialog.close();
$("#photo").onclick = () => zoom(photo);

let previousFrame;
function clearFrame() {
  if (!previousFrame) return;
  gsap.killTweensOf(previousFrame);
  previousFrame.remove();
  previousFrame = null;
}

function showFrame(n, animate = true) {
  const p = projects[current];
  if (moving) finishTransfer();
  clearFrame();
  const direction = Math.sign(n - frame);
  if (animate && !dialog.open && !reduced.matches && photo.naturalWidth && frame !== wrap(n,p.gallery.length)) {
    const outgoing = previousFrame = photo.cloneNode();
    outgoing.removeAttribute("style");
    outgoing.className = "previous-frame";
    outgoing.alt = "";
    $("#photo").append(outgoing);
  }
  frame = wrap(n, p.gallery.length);
  photo.src = p.gallery[frame];
  photo.alt = p.model + " 主图 " + (frame+1);
  $("#count").textContent = number(frame+1) + " / " + number(p.gallery.length);
  activate($("#thumbs"), frame);
  const strip = $("#thumbs"), thumb = strip.children[frame];
  strip.scrollTop = thumb.offsetTop - (strip.clientHeight - thumb.clientHeight)/2;
  strip.scrollLeft = thumb.offsetLeft - (strip.clientWidth - thumb.clientWidth)/2;
  if (previousFrame) {
    const outgoing = previousFrame;
    photo.decode().catch(()=>{}).then(() => {
      if (previousFrame !== outgoing) return;
      gsap.fromTo(outgoing, {clipPath:"inset(0% 0% 0% 0%)"}, {
        clipPath:direction > 0 ? "inset(0% 100% 0% 0%)" : "inset(0% 0% 0% 100%)",
        duration:.5, ease:"power3.inOut", onComplete:clearFrame
      });
    });
  }
}
$("#before").onclick = () => showFrame(frame-1);
$("#after").onclick = () => showFrame(frame+1);

const carouselPeriod = 4500;
let carouselTimer;
function renderProject(i) {
  current = i;
  const p = projects[i];
  $("#project-id").textContent = "PR." + number(i+1) + "/" + number(projects.length) + "  ·  " + p.model;
  $(".caption h1").textContent = p.model;
  $(".caption").style.setProperty("--case-size", (Math.min(8,26/p.model.length)) + "vw");
  $(".caption p").textContent = p.caption || p.description;
  $(".caption small").textContent = [p.year,category(p),"Amazon Listing"].filter(Boolean).join("　/　");
  $("#before").hidden = $("#after").hidden = p.gallery.length < 2;
  $("#thumbs").replaceChildren();
  p.gallery.forEach((src, k) => {
    const thumb = choice($("#thumbs"), "主图 " + (k+1), () => showFrame(k));
    const img = element("img", thumb);
    img.alt = "";
    img.src = src;
  });
  showFrame(Math.max(0, p.gallery.indexOf(p.cover)), false);

  $("#aplus sup").textContent = number(p.aplus.length);
  $("#modules").replaceChildren();
  const rotations = [];
  p.aplus.forEach((images, k) => {
    const block = element("div", $("#modules"));
    const name = p.model + " A+ 模块 " + (k+1);
    let selected = 0, transition;
    const button = choice(block, "放大 " + name, () => zoom(slides[selected]));
    button.className = "module";
    const slides = images.map((src, j) => {
      const img = element("img", button);
      img.loading = "lazy";
      img.draggable = false;
      img.alt = images.length === 1 ? name : name + " 第 " + (j+1) + " 张";
      img.style.visibility = j ? "hidden" : "visible";
      img.src = src;
      return img;
    });
    enableSwipe(button, slide);
    if (slides.length === 1) return;

    const bar = element("div", block, "", "frames");
    function slide(step) {
      if (!step || slides.length === 1) return;
      transition?.progress(1);
      const previous = slides[selected];
      selected = wrap(selected + step, slides.length);
      const next = slides[selected];
      next.style.visibility = "visible";
      activate(bar, selected);
      if (reduced.matches) {
        previous.style.visibility = "hidden";
        return;
      }
      const shift = Math.sign(step) * 100;
      transition = gsap.timeline({
        defaults: {duration:.62, ease:"power2.inOut", clearProps:"transform"},
        onComplete: () => previous.style.visibility = "hidden"
      });
      transition.to(previous, {xPercent:-shift}, 0).from(next, {xPercent:shift}, 0);
    }
    slides.forEach((img, j) => choice(bar, img.alt, () => slide(j - selected)));
    activate(bar, 0);
    let resumeAt = 0;
    block.onpointerdown = () => { resumeAt = performance.now() + carouselPeriod; };
    rotations.push(() => {
      if (performance.now() < resumeAt || document.hidden || dialog.open || reduced.matches) return;
      const {top,bottom} = block.getBoundingClientRect();
      if (top >= innerHeight || bottom <= $(".project-bar").offsetHeight) return;
      if (block.querySelector(":focus-visible") || (matchMedia("(hover:hover)").matches && bar.matches(":hover"))) return;
      slide(1);
    });
  });
  // Give each group a fixed turn so a pause or swipe cannot sync two groups.
  if (rotations.length) {
    let turn = 0;
    carouselTimer = setInterval(() => {
      rotations[turn]();
      turn = (turn + 1) % rotations.length;
    }, Math.max(800, carouselPeriod / rotations.length));
  }
  const next = wrap(current+1);
  $("#following").href = hash(next);
  $("#following img").src = projects[next].cover;
  $("#following strong").textContent = projects[next].model + " ↗";
}

const scrollToPart = target => target.scrollIntoView({behavior: reduced.matches ? "instant" : "smooth"});
$("#toGallery").onclick = () => scrollToPart($("#gallery"));
$("#toAplus").onclick = $("#explore").onclick = () => scrollToPart($("#aplus"));
function updateTabs() {
  if (page !== "project") return;
  const aplus = $("#aplus").getBoundingClientRect().top < innerHeight * .45;
  $("#toGallery").setAttribute("aria-pressed", !aplus);
  $("#toAplus").setAttribute("aria-pressed", aplus);
}
window.addEventListener("scroll", updateTabs, {passive:true});

let intro;
function finishIntro() {
  if (intro) intro.progress(1);
}

function openReel(rewind) {
  const style = new URLSearchParams(location.search).get("intro");
  const arc = style !== "single" && style !== "film";
  const count = Math.min(8, projects.length);
  const frames = Array.from({length:count}, (_, i) => wrap(current + count - 1 - i));
  if (rewind && count > 1) frames.unshift(current);
  const reel = element("div", $("#work"), "", "intro-reel");
  reel.setAttribute("aria-hidden", "true");
  const viewport = element("div", reel, "", "intro-window");
  const gate = element("div", viewport, "", "intro-gate");
  gate.classList.add(arc ? "arc" : style === "single" ? "single" : "film");
  const strip = element("div", gate, "", "intro-strip");
  const guides = element("div", viewport, "", "intro-guides");
  for (let i = 0; i < 4; i++) element("i", guides);
  const counter = element("div", reel, "", "intro-count");
  const top = element("div", element("div", counter), "", "intro-pr");
  element("span", top, "PR");
  element("span", top, ".", "intro-dot");
  const windowBox = element("span", top, "", "intro-slot");
  const digits = element("span", windowBox);
  const total = element("div", element("div", counter), "/" + number(projects.length));
  const angle = 29;
  for (const [i, index] of frames.entries()) {
    const img = element("img", strip);
    img.alt = "";
    img.src = preload(index).src;
    if (arc) img.style.transform = "rotate(" + angle*i + "deg)";
    element("span", digits, number(index+1));
  }

  const model = $("#headline h1");
  const name = model.textContent;
  const chrome = ".mast > :not(.brand), .position, .work-foot, #headline .subtitle";
  const previous = [cover, model, $(".subtitle")];
  gsap.killTweensOf(previous);
  gsap.set(previous, {clearProps:"transform,opacity,clipPath"});
  fitTitle();
  const reveal = modelReveal(model, rewind);
  // Match the thumbnail's object-fit: cover crop, including letterboxed posters.
  const scaleToWindow = () => {
    const {width,height} = box(cover);
    const slot = viewport.getBoundingClientRect();
    return width && height ? Math.max(slot.width/width, slot.height/height) : 1;
  };
  const crop = {
    scale: scaleToWindow,
    clipPath: () => {
      const scale = scaleToWindow();
      const slot = viewport.getBoundingClientRect();
      const {width,height} = cover.getBoundingClientRect();
      return "inset("+(height-slot.height/scale)/2+"px "+(width-slot.width/scale)/2+"px)";
    }
  };
  intro = gsap.timeline({
    defaults: {ease:"power3.inOut"},
    onComplete() {
      reel.remove();
      gsap.set(chrome, {clearProps:"opacity,visibility"});
      gsap.set(cover, {clearProps:"opacity,transform,clipPath"});
      model.textContent = name;
      intro = null;
      fitTitle();
    }
  });
  if (rewind) {
    intro.set(gate, {visibility:"hidden"})
      .set(cover, {clipPath:"inset(0px 0px)"})
      .to(chrome, {autoAlpha:0, duration:.24}, 0)
      .to(reveal.targets(), {yPercent:-112, duration:.32, stagger:.025, ease:"power2.in"}, 0)
      .to(cover, {...crop, duration:.48}, 0)
      .set(cover, {opacity:0}, .48)
      .set(gate, {visibility:"visible"}, .48);
  } else {
    gsap.set(chrome, {autoAlpha:0});
    gsap.set(cover, {opacity:0});
    intro.from(gate, {opacity:0, duration:.18}, 0);
  }

  const steps = frames.length - 1;
  const yPercent = -100 * steps / frames.length;
  const spin = {duration:.48 + steps*.085, ease:"sine.inOut"};
  intro.addLabel("roll", rewind ? .48 : .06)
    .from([top,total], {yPercent:105, duration:.42, stagger:.045, ease:"power3.out"}, "roll")
    .from(guides, {scale:1.35, opacity:0, duration:.32, ease:"power3.out"}, "roll")
    .to(digits, {yPercent, ...spin}, "roll")
    .to(strip, arc ? {rotation:-steps*angle, ...spin} : {yPercent, ...spin}, "roll")
    .addLabel("expand", "roll+=" + spin.duration)
    .to([top,total], {yPercent:-105, duration:.39, stagger:.045}, "expand-=.12")
    .to(guides, {scale:1.35, opacity:0, duration:.26, ease:"power2.out"}, "expand-=.06")
    .set(gate, {visibility:"hidden"}, "expand")
    .set(cover, rewind ? {opacity:1} : {...crop, opacity:1}, "expand")
    .to(cover, {scale:1, clipPath:"inset(0px 0px)", duration:1.06, ease:"power2.inOut"}, "expand")
    .add(reveal, "expand+=.16")
    .to(chrome, {autoAlpha:1, duration:.42, stagger:.035}, "expand+=.41");
  if (style !== "single") {
    intro.fromTo(gate, {clipPath:"inset(37.5% 0%)"}, {clipPath:"inset(0% 0%)", duration:.26}, "roll")
      .to(gate, {clipPath:"inset(37.5% 0%)", duration:.27}, "expand-=.27");
  }
}

const cursor = $("#pointer");
const mascot = $(".about-mascot");
function resetPointer() {
  cursor.hidden = true;
  document.body.classList.remove("custom-pointer");
}
function followPointer(e) {
  if (e.pointerType !== "mouse" || e.buttons || !finePointer.matches || reduced.matches || moving || intro || orbit || dialog.open) {
    if (!cursor.hidden) resetPointer();
    return;
  }
  const target = e.target.closest("#cover, #photo, .module, #following img");
  if (target) {
    const opening = target.id === "cover" || target.parentNode.id === "following";
    const text = opening ? "查看 ↗" : "放大 ＋";
    if (cursor.textContent !== text) cursor.textContent = text;
    cursor.style.translate = e.clientX +"px "+ e.clientY +"px";
    if (cursor.hidden) {
      cursor.hidden = false;
      document.body.classList.add("custom-pointer");
    }
  } else if (!cursor.hidden) resetPointer();
  if (page === "index" && !preview.hidden) {
    gsap.to(preview, { y:(e.clientY - innerHeight/2)*.025, rotation:(e.clientX/innerWidth-.5)*7, duration:.42, ease:"power3.out", overwrite:"auto" });
  }
  if (page === "about") {
    mascot.style.translate = (e.clientX/innerWidth-.5)*25 + "px " + (e.clientY/innerHeight-.5)*25 + "px";
  }
}
document.addEventListener("pointermove", followPointer, {passive:true});
document.documentElement.addEventListener("pointerleave", resetPointer);
window.addEventListener("blur", resetPointer);
window.addEventListener("scroll", resetPointer, {passive:true});
document.addEventListener("keydown", resetPointer);

let copyTimer;
$("#copy-email").onclick = async () => {
  const button = $("#copy-email"), address = $(".about-mail a");
  clearTimeout(copyTimer);
  try {
    await navigator.clipboard.writeText(address.textContent);
    button.textContent = "已复制 ✓";
  } catch {
    getSelection().selectAllChildren(address);
    button.textContent = "请手动复制";
  }
  copyTimer = setTimeout(() => button.textContent = "复制邮箱", 2000);
};

function route(playIntro = false) {
  const rewind = page === "work" && !intro && !orbit && !moving;
  clearInterval(carouselTimer);
  clearFrame();
  finishTransfer();
  resetPointer();
  toggleMenu(false);
  finishIntro();
  stopOrbit();
  const dest = location.hash.slice(1);
  const model = dest.startsWith("project/") && dest.split("/")[1]?.toUpperCase();
  if (model && !projects.some(p => p.model === model) && catalogue.some(p => p.model === model)) fillGroup("全部作品");
  const i = projects.findIndex(p => p.model === model);
  const next = i >= 0 ? "project" : ["index","about"].includes(dest) ? dest : "work";
  const opening = next === "project";
  const from = page;
  let source;
  if (opening && from === "work" && i === current) source = cover;
  if (opening && from === "index" && !preview.hidden && preview.src === new URL(projects[i].cover,document.baseURI).href) source = preview;
  if (opening && from === "project" && i === wrap(current+1)) source = $("#following img");
  if (next === "work" && from === "project") source = photo;
  const before = !reduced.matches && source?.naturalWidth ? box(source) : null;
  const outgoing = source?.src;
  if (opening && from !== "project") lastFocus = document.activeElement;
  if (dialog.open) dialog.close();
  page = next;
  document.body.classList.toggle("case", opening);
  $(".mast").hidden = opening;
  document.querySelectorAll("main > *").forEach(el => el.hidden = el.id !== page);
  $("nav").querySelectorAll("a").forEach(a => a.setAttribute("aria-current", a.hash === "#"+page ? "page" : "false"));
  preview.hidden = true;
  window.scrollTo({top:0, behavior:"instant"});
  if (opening) {
    renderProject(i);
    updateTabs();
  } else if (next === "work") {
    setHome(current);
  } else if (from !== "project") {
    $("#"+next).scrollTop = 0;
  }
  document.title = (opening ? projects[current].model + " — " : "") + "Jensen · Product Visual Design";
  if (opening) $("#return").focus({preventScroll:true});
  else if (from === "project") (lastFocus?.offsetWidth ? lastFocus : next === "index" ? $("#rows a") : $("#cover")).focus({preventScroll:true});
  if (reduced.matches) return;
  if (playIntro && page === "work") return openReel(rewind);
  const shared = before && before.width > 0 && before.y < innerHeight && before.y+before.height > 0;
  if (shared) movePoster(before, outgoing, opening ? photo : cover);
  const enter = (targets, offset, delay=0, stagger=0) => gsap.fromTo(targets,
    {opacity:0, y:offset}, {opacity:1, y:0, duration:.61, ease:"power3.out", stagger, delay, overwrite:true, clearProps:"transform,opacity"});
  if (opening) {
    enter(".project-bar", -16);
    enter(".caption > *", 36, .13, .055);
    enter("#thumbs button", 18, .17, .032);
    enter(".gallery-foot", 12, .22);
    gsap.fromTo(".gallery-step", {opacity:0}, {opacity:1, duration:.4, delay:.22, overwrite:true, clearProps:"opacity"});
    if (!shared) enter(photo, 36);
  } else if (page === "work") {
    reveal("#headline h1, .subtitle");
    if (!shared) enter(cover, 22);
  } else if (page === "index") {
    enter(".index-top", 16);
    revealRows();
  } else {
    enter("#about-title > span, .about-info > div", 32, 0, .055);
  }
}

$("#return").onclick = () => {
  if (history.state?.origin) history.back();
  else location.hash = "work";
};
document.addEventListener("click", e => {
  const link = e.target.closest('a[href^="#"]');
  if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  const replay = link.classList.contains("brand");
  if (replay && page === "work") return route(true);
  if (link.hash === location.hash) return;
  const url = new URL(link.hash, location.href);
  if (page === "project") history.replaceState(history.state, "", url);
  else history.pushState({origin:page}, "", url);
  route(replay);
});
window.addEventListener("popstate", () => route());
document.addEventListener("keydown", e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  if (!groupMenu.hidden && e.key === "Escape") {
    toggleMenu(false);
    groupButton.focus();
    return;
  }
  if (!groupMenu.hidden && ["ArrowUp","ArrowDown"].includes(e.key)) {
    e.preventDefault();
    const options = [...groupMenu.children];
    const at = options.indexOf(document.activeElement);
    const step = e.key === "ArrowDown" ? 1 : -1;
    options[wrap(at < 0 ? (step > 0 ? 0 : -1) : at+step, options.length)].focus();
    return;
  }
  if (page === "project" && (e.key === "ArrowLeft" || e.key === "ArrowRight")) {
    if (dialog.open ? !dialog.classList.contains("main-photo") : scrollY >= innerHeight / 2) return;
    e.preventDefault();
    if (projects[current].gallery.length > 1) {
      showFrame(frame + (e.key === "ArrowLeft" ? -1 : 1));
      if (dialog.open) zoom(photo);
    }
    return;
  }
  if (dialog.open) return;
  if (e.key==="Escape") {
    if (page==="project") $("#return").click();
    else if (page!=="work") location.hash="work";
    return;
  }
  const d = {ArrowRight:1,ArrowLeft:-1,ArrowUp:-1,ArrowDown:1}[e.key];
  if (!d) return;
  if (page==="work") move(d);
});

function nextAtEnd() {
  if (page === "project" && !moving && !dialog.open && !reduced.matches &&
      window.scrollY + innerHeight >= document.documentElement.scrollHeight - 2) {
    $("#following").click();
  }
}
let bottomTime = 0;
window.addEventListener("wheel", e => {
  if (page!=="project" || e.deltaY<=0 || e.ctrlKey || dialog.open) return;
  const time = performance.now();
  if (time-bottomTime>180 && e.deltaY>5) nextAtEnd();
  bottomTime = time;
}, {passive:true});
let touchY;
window.addEventListener("touchstart", e => {
  touchY = page==="project" && scrollY+innerHeight>=document.documentElement.scrollHeight-2 ? e.touches[0].clientY : null;
}, {passive:true});
window.addEventListener("touchend", e => {
  if (touchY!==null && touchY-e.changedTouches[0].clientY>55) nextAtEnd();
}, {passive:true});
cover.onload = () => {
  if (!intro || intro.time() < intro.labels.expand) fitTitle();
};
window.addEventListener("resize", () => {
  finishTransfer();
  if (page !== "work") return;
  if (intro && cover.style.transform) finishIntro();
  stopOrbit();
  fitTitle();
});
route(true);
