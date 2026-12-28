const $ = selector => document.querySelector(selector);
const projects = window.PORTFOLIO_ADMIN_CATALOG;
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

const covers = projects.map((p, i) => {
  const im = new Image();
  im.alt = p.model + " " + p.description;
  choice($("#marks"), im.alt, () => select(i));
  const link = element("a", $("#rows"), "", "row");
  link.href = hash(i);
  element("small", link, "PR." + number(i+1), "mono");
  element("b", link, p.model);
  element("span", link, p.description);
  element("small", link, p.year, "mono");
  element("i", link, "↗");
  link.onmouseenter = () => {
    $("#preview").src = p.cover;
    $("#preview").hidden = false;
  };
  link.onmouseleave = () => $("#preview").hidden = true;
  return im;
});
const years = projects.map(p => p.year).filter(Boolean).sort();
$("#years").textContent = years[0] + " — " + years.at(-1);
$("#total").textContent = "/" + number(projects.length);
$("#index sup").textContent = number(projects.length);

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

async function bend(image, from, target, amount) {
  if (reduced.matches) return;
  if (compact.matches || !image.naturalWidth) {
    await gsap.fromTo(target, { opacity: 0 }, { opacity: 1, duration: .32, clearProps: "opacity" });
    return;
  }
  target.style.visibility = "hidden";
  try {
    curl ??= createCurl($("#motion"));
    curl.start();
    const layer = curl.sheet(image, from, box(target), amount);
    const state = {progress:0};
    const paint = () => {
      curl.clear();
      layer.draw(state.progress);
    };
    paint();
    await gsap.to(state, {progress:1, duration:.74, ease:"power2.inOut", onUpdate:paint});
    layer.dispose();
    curl.hide();
  } finally {
    target.style.visibility = "";
  }
}

function modelReveal(model) {
  const name = model.textContent;
  model.textContent = "";
  const chars = Array.from(name, char => element("span", model, char));
  gsap.set(chars, {display:"inline-block", yPercent:108});
  return gsap.to(chars, {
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
  if (e.ctrlKey || moving || page !== "work") return;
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
    start = [e.clientX, e.clientY];
    dragged = false;
  });
  target.addEventListener("pointercancel", () => start = null);
  target.addEventListener("pointerup", e => {
    if (!start) return;
    const dx = e.clientX - start[0], dy = e.clientY - start[1];
    start = null;
    const value = vertical && Math.abs(dy) > Math.abs(dx) ? dy : dx;
    if (Math.abs(value) > 34) {
      dragged = true;
      onSwipe(-Math.sign(value));
    }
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

function showFrame(n, animate = true) {
  const p = projects[current];
  frame = wrap(n, p.gallery.length);
  photo.src = p.gallery[frame];
  photo.alt = p.model + " 主图 " + (frame+1);
  $("#count").textContent = number(frame+1) + " / " + number(p.gallery.length);
  activate($("#thumbs"), frame);
  const strip = $("#thumbs"), thumb = strip.children[frame];
  strip.scrollTop = thumb.offsetTop - (strip.clientHeight - thumb.clientHeight)/2;
  strip.scrollLeft = thumb.offsetLeft - (strip.clientWidth - thumb.clientWidth)/2;
  if (animate && !reduced.matches) gsap.fromTo(photo, { opacity: .25, scale: .985 }, { opacity: 1, scale: 1, duration: .32, overwrite: true, clearProps: "transform,opacity" });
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
  $(".caption small").textContent = p.year + "　/　Amazon Listing";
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
    if (slides.length === 1) return;

    const bar = element("div", block, "", "frames");
    function slide(step) {
      if (!step) return;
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
    enableSwipe(button, slide);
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

function openReel() {
  const count = Math.min(4, projects.length);
  const reel = element("div", $("#work"), "", "intro-reel");
  reel.setAttribute("aria-hidden", "true");
  const viewport = element("div", reel, "", "intro-window");
  const strip = element("div", viewport, "", "intro-strip");
  const counter = element("div", reel, "", "intro-count");
  const top = element("div", counter);
  element("span", top, "PR.");
  const windowBox = element("span", top, "", "intro-slot");
  const digits = element("span", windowBox);
  const total = element("div", counter, "/" + number(projects.length));
  for (let i = count; i > 0; i--) {
    const img = element("img", strip);
    img.alt = "";
    img.src = preload(i - 1).src;
    element("span", digits, number(i));
  }

  const model = $("#headline h1");
  const name = model.textContent;
  const chrome = ".mast > :not(.brand), .position, .work-foot, #headline .subtitle";
  const square = () => {
    const {width,height} = box(cover);
      return Math.min(width,height) || strip.getBoundingClientRect().width;
  };
  intro = gsap.timeline({
    defaults: {ease:"power3.inOut"},
    onComplete() {
      reel.remove();
      gsap.set(chrome + ", #cover img", {clearProps:"opacity,transform,clipPath"});
      model.textContent = name;
      intro = null;
      fitTitle();
    }
  });
  intro.set(chrome + ", #cover img", {opacity:0})
      .from([top,total], {yPercent:65, opacity:0, duration:.4, stagger:.055, ease:"power3.out"})
      .from(strip, {opacity:0, duration:.16}, 0)
      .to([strip,digits], {yPercent:-100 * (count-1)/count, duration:.78, ease:"power2.inOut"}, .04)
      .addLabel("expand")
      .to(counter, {yPercent:-48, opacity:0, duration:.42, ease:"sine.inOut"}, "expand")
      .set(strip, {visibility:"hidden"}, "expand")
    .set(cover, {
      opacity:1,
        scale: () => strip.getBoundingClientRect().width / square(),
      clipPath: () => {
        const size = square();
          const {width,height} = cover.getBoundingClientRect();
          return "inset("+(height-size)/2+"px "+(width-size)/2+"px)";
      }
      }, "expand")
      .to(cover, {scale:1,clipPath:"inset(0px 0px)",duration:1.1,ease:"sine.inOut"}, "expand")
      .add(modelReveal(model), "expand+=.22")
      .to(chrome, {opacity:1,duration:.5,stagger:.035}, "expand+=.48");
}

async function route(initial = false) {
  clearInterval(carouselTimer);
  finishIntro();
  stopOrbit();
  const dest = location.hash.slice(1);
  const i = projects.findIndex(p => p.model === dest.split("/")[1]?.toUpperCase());
  const next = i >= 0 && dest.startsWith("project/") ? "project" : ["index","about"].includes(dest) ? dest : "work";
  const opening = next === "project";
  const from = page;
  const source = from === "work" ? cover : from === "project" && opening ? $("#following img") : photo;
  const shared = !initial && ((from === "work" && opening && i===current) ||
    (from === "project" && (next === "work" || (opening && i===wrap(current+1)))));
  const before = shared && source.naturalWidth ? box(source) : null;
  const outgoing = source.src;
  const oldImage = new Image();
  if (before) oldImage.src = outgoing;
  if (!initial && from !== "project") lastFocus = document.activeElement;
  page = next;
  document.body.classList.toggle("case", opening);
  $(".mast").hidden = opening;
  document.querySelectorAll("main > *").forEach(el => el.hidden = el.id !== page);
  $("nav").querySelectorAll("a").forEach(a => a.setAttribute("aria-current", a.hash === "#"+page ? "page" : "false"));
  $("#preview").hidden = true;
  window.scrollTo(0,0);
  if (opening) {
    renderProject(i);
    updateTabs();
  } else if (next === "work") {
    setHome(current);
  }
  document.title = (opening ? projects[current].model + " — " : "") + "Jensen · Product Visual Design";
  if (dialog.open) dialog.close();
  if (opening) $("#return").focus({preventScroll:true});
  else if (from === "project") (lastFocus?.offsetWidth ? lastFocus : $("#cover")).focus({preventScroll:true});
  const target = opening ? photo : cover;
  if (!initial && !reduced.matches && before && before.y < innerHeight && before.y+before.height>0 && outgoing === target.src) {
    moving = true;
    try {
      await oldImage.decode().catch(()=>{});
      await bend(oldImage, before, target, opening ? 1.3 : -1.3);
    } finally { moving = false; }
  } else if (initial && page === "work" && !reduced.matches) {
    openReel();
    return;
  } else if (!reduced.matches) {
    gsap.fromTo($("#"+page), {opacity:0}, {opacity:1,duration:.38,clearProps:"opacity"});
  }
  if (next === "work") reveal("#headline h1, .subtitle");
}

$("#return").onclick = () => {
  if (history.state?.origin) history.back();
  else location.hash = "work";
};
document.addEventListener("click", e => {
  const link = e.target.closest('a[href^="#"]');
  if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
  e.preventDefault();
  if (moving || link.hash === location.hash) return;
  if (page === "project") history.replaceState(history.state, "", link.hash);
  else history.pushState({origin:page}, "", link.hash);
  route();
});
window.addEventListener("popstate", () => route());
document.addEventListener("keydown", e => {
  if (e.altKey || e.ctrlKey || e.metaKey) return;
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
cover.onload = fitTitle;
window.addEventListener("resize", () => {
  if (page !== "work") return;
  // The opening strip stays responsive until the cover crop is measured.
  if (intro && intro.time() >= intro.labels.expand) finishIntro();
  stopOrbit();
  fitTitle();
});
route(true);
