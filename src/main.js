import { playHeroIntro } from './hero-intro.js';
import { enableSceneTransition } from './scene-transition.js';
import { enableMenuPopup } from './menu-popup.js';
import { createExhibitStack } from './exhibit-stack.js';
import { createInterEraTransition } from './inter-era-transition.js';
import './styles/scene-transition.css';
import './styles/menu-popup.css';
import './styles/extension.css';
import { createExtensionRoute } from './extension-route.js';
import { createExtensionSlide } from './extension-slides.js';
import { exhibits as lateExhibits } from './extension-exhibits.js';

const cube = document.querySelector('.exhibition-title__cube');
const sourceTemplate = cube.querySelector('template');
const sources = sourceTemplate.content.cloneNode(true);
const userAgent = navigator.userAgent;
const isAppleMobile = /iPhone|iPad|iPod/.test(userAgent)
  || (/Macintosh/.test(userAgent) && navigator.maxTouchPoints > 1);
const isMacSafari = /Macintosh/.test(userAgent) && /Version\/.*Safari\//.test(userAgent)
  && !/Chrome\/|Chromium\/|Edg\/|OPR\//.test(userAgent);

// Prefer the tested alpha path on Apple mobile, including iPad desktop browsing mode.
if (isAppleMobile || isMacSafari) {
  sources.prepend(sources.lastElementChild);
}
// The inert sources keep the cube off the network while Opening is getting ready.
const cubeObserver = new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting) prepareCube();
});
cubeObserver.observe(cube);

function prepareCube() {
  if (!sourceTemplate.parentNode) return;
  cubeObserver.disconnect();
  cube.preload = 'auto';
  sourceTemplate.replaceWith(sources);
}

const era = document.querySelector('#era-01');
const prompt = document.querySelector('#era-02');
const root = document.documentElement;
const isPromptInView = () => root.hasAttribute('data-prompt-arrived');
let extension;
const promptExhibits = createExhibitStack(prompt, {
  isInView: isPromptInView,
  onSettled: (index) => { if (index >= 1) extension?.warmPrompt(); },
});
const exhibits = createExhibitStack(era, {
  isInView: () => !isPromptInView() && (root.hasAttribute('data-era-arrived') || root.hasAttribute('data-era-in-view')),
  onSettled(index) {
    if (index < 1) return;
    preparePrompt();
    extension?.warmDream();
  },
});
const promptObserver = new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting) preparePrompt();
}, { rootMargin: '160px' });
promptObserver.observe(prompt.querySelector('.era-slide__media'));

function preparePrompt() {
  promptObserver.disconnect();
  promptExhibits.prepareCurrent();
}

const exhibitMedia = era.querySelector('.era-slide__media');
const exhibitObserver = new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting) prepareExhibit();
}, { rootMargin: '160px' });
exhibitObserver.observe(exhibitMedia);

function prepareExhibit() {
  exhibitObserver.disconnect();
  exhibits.prepareFirst();
}

const hero = document.querySelector('.hero');
const exhibition = document.querySelector('.exhibition-title');
const product = document.querySelector('#era-05');
const productVideo = product.querySelector('video');
const productSource = productVideo.querySelector('template');

function prepareProduct() {
  if (!productSource.parentNode) return;
  productVideo.autoplay = false;
  productVideo.preload = 'auto';
  productSource.replaceWith(productSource.content);
  productVideo.load();
}

function enableExhibition(setScrollPrompt, playMenuLabel) {
  const stage = document.querySelector('#gallery-extension');
  stage.append(...lateExhibits.slice(1).map((item, index) => createExtensionSlide(prompt, item, index + 1)));
  productVideo.autoplay = false;
  extension = createExtensionRoute(stage, document.querySelector('#gallery-rift'), prompt, exhibits, promptExhibits, product);
  const interEra = createInterEraTransition(era, prompt, exhibits, promptExhibits);
  enableSceneTransition(hero, exhibition, setScrollPrompt, era, prepareExhibit, { exhibits, interEra, promptExhibits, extension });
  enableMenuPopup(hero.querySelector('.hero__menu'), document.querySelector('#menu-popup'), playMenuLabel,
    (position) => !interEra.active && !exhibits.active && !promptExhibits.active && extension.jump(position));
  if (import.meta.env.DEV) {
    const target = new URLSearchParams(location.search).get('scene');
    const destinations = { prompt: 0, control: 1, outpainting: 3, interlude02: 4, precision: 6, character: 8 };
    if (Object.hasOwn(destinations, target)) extension.jump(destinations[target]);
    if (target === 'dream' || target === 'interlude01') {
      root.setAttribute('data-era-arrived', '');
      exhibits.showLast();
      window.scrollTo({ top: era.offsetTop, behavior: 'instant' });
      if (target === 'interlude01') extension.openDream();
    }
  }
}

if (import.meta.env.DEV && new URLSearchParams(location.search).get('scene') === 'product') {
  root.dataset.productPreview = '';
  hero.querySelector('video').autoplay = false;
  hero.querySelector('video').pause();
  product.hidden = false;
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) {
      prepareProduct();
      productVideo.play().catch(() => {});
    } else productVideo.pause();
  }).observe(product);
} else {
  root.dataset.sceneTransition = 'loading';
  playHeroIntro(hero, enableExhibition).then(prepareCube);
}
