import { exhibits } from './extension-exhibits.js';

export function createExtensionSlide(model, item, index) {
  const slide = model.cloneNode(true);
  const { era, number, title, description } = item;
  slide.id = 'cube-exhibit-' + index;
  slide.classList.add('cube-slide');
  slide.classList.toggle('era-slide--media-first', era.mediaFirst === true);
  slide.dataset.era = era.key;
  const heading = slide.querySelector('.era-slide__title');
  heading.id = 'cube-era-title-' + index;
  slide.setAttribute('aria-labelledby', heading.id);
  const [label, subtitle, dates] = slide.querySelectorAll('.era-slide__era p');
  label.textContent = 'Era ' + era.number;
  heading.textContent = era.title;
  subtitle.textContent = era.description;
  dates.textContent = era.dates;
  const exhibit = slide.querySelector('.era-slide__exhibit');
  const caption = exhibit.firstElementChild;
  exhibit.replaceChildren(caption);
  caption.querySelector('h3').textContent = title;
  caption.querySelector('p').textContent = description;
  slide.querySelector('[data-exhibit-number]').textContent = number;
  slide.querySelector('[data-exhibit-announcement]').textContent = 'Slide ' + number + ' of 3';
  const media = slide.querySelector('.era-slide__media');
  const video = media.querySelector('video');
  media.replaceChildren(video);
  video.setAttribute('aria-label', title);
  const source = video.querySelector('template')?.content.querySelector('source');
  const file = 'Era_' + era.number + '_Slide_0' + number;
  const version = file === 'Era_03_Slide_03' ? '?v=35d0a929b4' : '';
  video.dataset.poster = file + '.webp' + version;
  if (source) source.src = import.meta.env.BASE_URL + 'videos/' + file + '.mp4' + version;

  for (const other of exhibits.filter((entry) => entry.era === era && entry !== item)) {
    const sizer = caption.cloneNode(true);
    sizer.removeAttribute('data-exhibit-visible');
    sizer.classList.add('cube-caption-sizer');
    sizer.setAttribute('aria-hidden', 'true');
    sizer.querySelector('h3').textContent = other.title;
    sizer.querySelector('p').textContent = other.description;
    exhibit.append(sizer);
  }
  return slide;
}
