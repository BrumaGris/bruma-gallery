import { playHeroIntro } from './hero-intro.js';
import { enableSceneTransition } from './scene-transition.js';
import { enableMenuPopup } from './menu-popup.js';
import { createExhibitStack } from './exhibit-stack.js';
import { createInterEraTransition } from './inter-era-transition.js';
import './styles/scene-transition.css';
import './styles/menu-popup.css';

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
const promptExhibits = createExhibitStack(prompt, { isInView: isPromptInView });
const exhibits = createExhibitStack(era, {
  isInView: () => !isPromptInView() && (root.hasAttribute('data-era-arrived') || root.hasAttribute('data-era-in-view')),
  onSettled: (index) => { if (index >= 1) preparePrompt(); },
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
document.documentElement.dataset.sceneTransition = 'loading';
playHeroIntro(hero, (setScrollPrompt, playMenuLabel) => {
  const interEra = createInterEraTransition(era, prompt, exhibits, promptExhibits);
  enableSceneTransition(hero, exhibition, setScrollPrompt, era, prepareExhibit, { exhibits, interEra, promptExhibits });
  enableMenuPopup(hero.querySelector('.hero__menu'), document.querySelector('#menu-popup'), playMenuLabel);
}).then(prepareCube);
