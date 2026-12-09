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
import { pauseMedia, prepareMedia } from './media-loader.js';

const cube = document.querySelector('.exhibition-title__cube');
const sourceTemplate = cube.querySelector('template');
const sources = sourceTemplate.content;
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
  if (entry.isIntersecting && !root.hasAttribute('data-extension')) prepareCube(true);
  else pauseMedia(cube, { suspend: false });
});


function prepareCube(play = false) {
  prepareMedia(cube, { play });
}

const era = document.querySelector('#era-01');
const prompt = document.querySelector('#era-02');
const root = document.documentElement;
const isPromptInView = () => root.hasAttribute('data-prompt-arrived');
let extension;
const promptExhibits = createExhibitStack(prompt, {
  isInView: isPromptInView,
  onSettled: (index) => { if (index === 2) extension?.warmPrompt(); },
});
const exhibits = createExhibitStack(era, {
  isInView: () => !isPromptInView() && (root.hasAttribute('data-era-arrived') || root.hasAttribute('data-era-in-view')),
  onSettled(index) {
    if (index === 2) extension?.warmDream();
  },
});
const exhibitMedia = era.querySelector('.era-slide__media');
const exhibitObserver = new IntersectionObserver(([entry]) => {
  if (entry.isIntersecting && !isPromptInView()) prepareExhibit(true);
});


function prepareExhibit(play = false, prepareNext = false) {
  if (prepareNext) exhibits.prepareCurrent({ play, prepareNext });
  else exhibits.prepareFirst(play);
}

const hero = document.querySelector('.hero');
const eye = hero.querySelector('.hero__eye');
const exhibition = document.querySelector('.exhibition-title');
const product = document.querySelector('#era-05');
const productVideo = product.querySelector('video');
const linkedEra = new URLSearchParams(location.search).get('era');
const extensionSlides = lateExhibits.slice(1).map((item, index) => createExtensionSlide(prompt, item, index + 1));
const linkedVideos = { dream: exhibits.firstVideo, prompt: promptExhibits.firstVideo, product: productVideo };
const linkedVideo = Object.hasOwn(linkedVideos, linkedEra) ? linkedVideos[linkedEra] : undefined;
const openingTarget = linkedVideo ?? extensionSlides.find((slide) => slide.dataset.era === linkedEra)?.querySelector('video');

function enableExhibition(setScrollPrompt, playMenuLabel) {
  cubeObserver.observe(cube);
  exhibitObserver.observe(exhibitMedia);
  const stage = document.querySelector('#gallery-extension');
  stage.append(...extensionSlides);
  productVideo.autoplay = false;
  extension = createExtensionRoute(stage, document.querySelector('#gallery-rift'), prompt, exhibits, promptExhibits, product);
  const interEra = createInterEraTransition(era, prompt, exhibits, promptExhibits);
  const showOpening = enableSceneTransition(hero, exhibition, setScrollPrompt, era, prepareExhibit, { exhibits, interEra, promptExhibits, extension });
  async function navigateToEra(name, signal) {
    if (interEra.active || exhibits.active || promptExhibits.active) return false;
    const depart = name !== 'opening' &&
      (root.hasAttribute('data-menu-open') || root.hasAttribute('data-gallery-ready'));
    if (depart) {
      root.dataset.headerDeparting = '';
      const header = document.querySelector('.hero__header');
      // Flush the new transform before waiting for its actual transition, including reduced motion.
      getComputedStyle(header).transform;
      await Promise.allSettled(header.getAnimations().map(animation => animation.finished));
      if (signal.aborted) return false;
    }
    const arrived = await extension.jumpToEra(name, signal);
    if (depart && (!arrived || !root.hasAttribute('data-menu-open'))) delete root.dataset.headerDeparting;
    if (arrived && name === 'opening') showOpening();
    return arrived;
  }
  if (import.meta.env.DEV && window.frameElement && new URLSearchParams(location.search).has('motion-session')) {
    const lab = parent.motionLab;
    if (lab) {
      window.addEventListener('keydown', lab.shortcut, true);
      lab.connect(async target => {
        if (interEra.active || exhibits.active || promptExhibits.active || extension.active || root.hasAttribute('data-menu-open')) return false;
        const signal = new AbortController().signal;
        if (/^\d+$/.test(target)) return extension.jumpWhenReady(Number(target), signal);
        if (['start', 'end', 'footer'].includes(target)) {
          if (!await navigateToEra('product', signal)) return false;
          extension.openTuningGallery(target);
          return true;
        }
        return navigateToEra(target, signal);
      });
    }
  }
  enableMenuPopup(hero.querySelector('.hero__menu'), document.querySelector('#menu-popup'), playMenuLabel, navigateToEra);
  let footerRequest;
  document.addEventListener('bruma-era-link', (event) => {
    footerRequest?.abort();
    footerRequest = new AbortController();
    navigateToEra(event.detail, footerRequest.signal);
  });
  if (linkedEra) navigateToEra(linkedEra, new AbortController().signal);
  new IntersectionObserver(([entry]) => {
    if (entry.isIntersecting) prepareMedia(eye, { play: true });
    else pauseMedia(eye, { suspend: false });
  }).observe(eye);
  if (import.meta.env.DEV) {
    const target = new URLSearchParams(location.search).get('scene');
    const destinations = { prompt: 0, control: 1, outpainting: 3, interlude02: 4, precision: 6, character: 8, workspace: 9 };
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
    if (entry.isIntersecting) prepareMedia(productVideo, { play: true });
    else pauseMedia(productVideo);
  }).observe(product);
} else {
  root.dataset.sceneTransition = 'loading';
  playHeroIntro(hero, enableExhibition, openingTarget ? [] : [cube, exhibits.currentVideo], openingTarget);
}
