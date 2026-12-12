// The plate, mouse pointer and pencil lines are drawn at the same scale so
// the planet can fly between their centres without switching to a new image.
const spark = 'M0-21Q1-2 16 0Q1 2 0 21Q-1 2-16 0Q-1-2 0-21Z';

function glints() {
  return [
    [84,328,1.2],[158,177,.75],[806,95,.7],[965,221,.5],[903,747,1.4],[883,797,.55],
    [72,829,.68],[691,933,.58],[121,575,.48],[338,880,1.1],[677,48,.4],[602,945,.47],
  ].map(([x,y,k], i) => `<svg class="sp-glint" style="left:${x/10}%;top:${y/10}%;width:${k*4}%" viewBox="-22 -22 44 44">
    <path d="${spark}" fill="${['#fff5ab','#e5e0ff','#cdc8ff'][i%3]}"/>
  </svg>`).join('');
}

function graduations() {
  const marks = [];
  for (let i=0; i<120; i++) {
    const len = i%10 === 0 ? 23 : i%5 === 0 ? 14 : 6;
    marks.push(`<path d="M500 45v${len}" transform="rotate(${i*3} 500 500)"/>`);
  }
  return marks.join('');
}

const makeNode = (x, y, text, fill, tilt) => `<g transform="translate(${x} ${y}) rotate(${tilt})"><g>
  <path fill="${fill}" stroke="#2c2341" stroke-width="4"
    d="M-89 1Q-90-37-72-38Q1-40 68-38Q90-37 88-17L89 20Q88 37 69 38L-70 37Q-91 38-90 21Z"/>
  <path fill="none" stroke="#2c2341" stroke-width="1.5"
    d="M-87 5Q-90-38-74-35Q-9-41 61-36Q88-37 90-20M88 21Q84 38 50 36L-78 39Q-90 37-90 17"/>
  <text text-anchor="middle" y="16" fill="#302642">${text}</text>
</g></g>`;

function coils() {
  return Array.from({length:12},(_,i) => `<i style="top:${8+i*7.6}%"></i>`).join('');
}

export function artwork() {
  return `
    <div class="sp-radar">
      <svg viewBox="0 0 1000 1000" fill="none" stroke="#e4ddff">
        <circle cx="500" cy="500" r="466" opacity=".33"/>
        <circle cx="500" cy="500" r="404" stroke-dasharray="4 7" opacity=".35"/>
        <circle cx="500" cy="500" r="310" opacity=".33"/>
        <path d="M15 500h970M500 14v971" stroke-dasharray="8 8" opacity=".28"/>
        <g stroke-width="1.7" opacity=".67">${graduations()}</g>
      </svg>
    </div>
    <div class="sp-ellipse">
      <svg viewBox="0 0 1000 1000" fill="none" stroke="#d4caff" stroke-width="1.5">
        <ellipse cx="500" cy="500" rx="594" ry="264" transform="rotate(30 500 500)" opacity=".51"/>
        <ellipse cx="500" cy="500" rx="577" ry="183" transform="rotate(-42 500 500)" stroke-dasharray="6 10" opacity=".79"/>
        <circle cx="105" cy="416" r="9" fill="#fff3ae" stroke="none"/>
        <circle cx="791" cy="913" r="4" fill="#f7feef" stroke="none"/>
      </svg>
    </div>
    ${glints()}
    <div class="sp-booklet">
      <div class="sp-backing"></div>
      <div class="sp-print">
        <div class="sp-photo"></div>
        <svg viewBox="0 0 730 860">
          <g class="sp-typeset" fill="#494171">
            <text x="46" y="56">SKETCHBOOK</text>
            <text x="365" y="56" text-anchor="middle">THE NIGHT SKY</text>
            <text x="683" y="56" text-anchor="end">PLATE  01</text>
            <path d="M45 75H685M45 812H685" fill="none" stroke="currentColor" stroke-width="2"/>
          </g>
          <text x="44" y="186" fill="#252043" class="sp-title">Drawing Saturn</text>
          <g transform="translate(531 153)" class="sp-swatches">
            <circle r="17" fill="#ffcf6a"/><circle r="17" cx="45" fill="#f58e37"/>
            <circle r="17" cx="90" fill="#aa98fa"/><circle r="17" cx="135" fill="#372b6e"/>
          </g>
          <g fill="none" stroke="#342b51" stroke-width="3">
            <circle cx="134" cy="701" r="37"/>
            <g transform="translate(365 701) rotate(-20)">
              <ellipse rx="70" ry="20"/>
              <circle r="36" fill="#fdf9f0"/>
              <path d="M-70 0a70 20 0 1 0 140 0"/>
            </g>
            <g transform="translate(596 701) rotate(-20)" stroke-linecap="round">
              <ellipse rx="70" ry="20"/>
              <circle r="36" fill="#ffce72"/>
              <path d="M-26-21Q-4-11 24-21M-32-6Q-6 4 31-6M-23 17Q0 26 26 16" stroke="#d17f43" stroke-width="4.5"/>
              <path d="M-70 0a70 20 0 1 0 140 0"/>
            </g>
          </g>
          <g text-anchor="middle" fill="#443a63" class="sp-diagram">
            <text x="134" y="781">Start with a circle</text><text x="365" y="781">Add the rings</text><text x="596" y="781">Paint the bands</text>
          </g>
        </svg>
        <div class="sp-fiber"></div>
      </div>
      <svg class="sp-clip" viewBox="0 0 100 160" fill="none" stroke-width="10" stroke-linecap="round">
        <defs>
          <linearGradient id="sp-brass" x1="0" x2=".92" y1="0" y2=".35">
            <stop stop-color="#70402f"/><stop offset=".18" stop-color="#ffb049"/>
            <stop offset=".23" stop-color="#fff8b0"/><stop offset=".43" stop-color="#ffe6a2"/>
            <stop offset=".60" stop-color="#aa542b"/><stop offset=".77" stop-color="#e29740"/>
            <stop offset=".93" stop-color="#fff1b2"/><stop offset="1" stop-color="#c78751"/>
          </linearGradient>
        </defs>
        <path stroke="#6e301d" stroke-width="12" d="M21 42Q21 10 49 10Q77 10 77 39L77 125Q77 150 56 150Q35 150 35 125L35 68Q35 53 47 53Q59 53 59 68L59 112"/>
        <path stroke="url(#sp-brass)" d="M21 42Q21 10 49 10Q77 10 77 39L77 125Q77 150 56 150Q35 150 35 125L35 68Q35 53 47 53Q59 53 59 68L59 112"/>
        <path stroke="#ffedbc" stroke-width="2.2" d="M19 42Q19 9 48 7Q74 7 74 39L74 124Q75 144 57 148Q33 149 33 125L33 68Q33 52 47 51Q57 51 57 68L57 110"/>
      </svg>
    </div>
    <div class="sp-map">
      <div class="sp-pad">
        <div class="sp-tab"></div>
        <div class="sp-sheet"><div class="sp-fiber"></div></div>
        <div class="sp-coils">${coils()}</div>
      </div>
      <div class="sp-border"></div>
      <svg viewBox="0 0 1000 1000">
        <g class="sp-hand">
          <path fill="none" stroke="#d4bafa" stroke-width="19" opacity=".7" stroke-linecap="round" d="M411 723Q503 713 600 721"/>
          <text x="500" y="715" font-size="84" text-anchor="middle" fill="#2e2540">Night sky</text>
          <g class="sp-nodes">
            ${makeNode(246,269,'Planets','#e4fa91',-3)}
            ${makeNode(749,269,'Stars','#d6c2ff',1.4)}
            ${makeNode(222,755,'Moons','#bddcfe',1.2)}
            ${makeNode(770,755,'Comets','#ffde94',-2.2)}
          </g>
        </g>
        <g stroke="#302644" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round" class="sp-trace">
          <path pathLength="1" d="M246 418Q186 399 225 317M207 327L225 317L228 341"/>
          <path pathLength="1" d="M751 423Q814 392 774 320M770 340L774 320L797 331"/>
          <path pathLength="1" d="M351 666Q315 666 269 703M277 685L269 703L289 701"/>
          <path pathLength="1" d="M645 662Q683 656 725 697M706 689L725 697L717 676"/>
        </g>
        <g stroke="#352951" stroke-width="3">
          <path d="${spark}" fill="#e4fa91" transform="translate(833 548) scale(1.3)"/>
          <path d="${spark}" fill="#ffd581" transform="translate(135 473) scale(1.1)"/>
          <path d="${spark}" fill="#ddbfff" transform="translate(171 578) rotate(-12)"/>
          <path d="${spark}" fill="#ffd581" transform="translate(589 303) scale(1.3)"/>
          <path d="${spark}" fill="#d2cdff" transform="translate(406 289)"/>
        </g>
      </svg>
    </div>
    <div class="sp-orbits">
      <svg viewBox="0 0 1000 1000" fill="none" stroke="#fff1b4" stroke-linecap="round">
        <g transform="rotate(-12 500 500)" stroke-width="4" stroke-linejoin="round">
          <path class="sp-flight" pathLength="1" d="M201 237C356 68 683 67 687 211C689 265 574 227 673 153C774 82 940 112 974 181L927 167L974 181L966 135"/>
        </g>
      </svg>
      <div class="sp-near-moon"><img loading="lazy" decoding="async" src="./assets/story/moon.webp" width="220" height="220" alt=""></div>
    </div>
    <div class="sp-world">
      <img class="sp-planet" width="1600" height="800" decoding="async" loading="lazy" alt="" src="./assets/story/saturn.webp">
    </div>
    <div class="sp-frame">
      <div class="sp-crop"><i></i><i></i><i></i><i></i></div>
      <svg class="sp-cursor" viewBox="0 0 96 112">
        <defs>
          <linearGradient id="sp-pointer" x1="0" x2=".8" y1="0" y2="1">
            <stop stop-color="#faffcf"/><stop offset=".45" stop-color="#e7fb88"/><stop offset=".98" stop-color="#adcf42"/>
          </linearGradient>
        </defs>
        <path d="M10 8Q8 3 14 5L89 59Q94 63 86 64L55 66L34 96Q31 100 30 94Z" stroke="#332453" stroke-linejoin="round" stroke-width="6" fill="url(#sp-pointer)"/>
        <path d="M17 14L77 57M18 17L34 81" stroke="#fffbe9" stroke-width="3" fill="none" stroke-linecap="round"/>
      </svg>
    </div>

  `;
}
