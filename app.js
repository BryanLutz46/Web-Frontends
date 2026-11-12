const WINT_LAT = 47.4988;
const WINT_LON = 8.7237;

const weatherCodes = {
  0: 'Klar',
  1: 'Meist klar',
  2: 'Teilweise bewölkt',
  3: 'Bewölkt',
  45: 'Nebel',
  48: 'Nebel mit Reif',
  51: 'Leichter Regen',
  53: 'Mäßiger Regen',
  55: 'Starker Regen',
  56: 'Gefrierender leichter Regen',
  57: 'Gefrierender starker Regen',
  61: 'Leichter Schneefall',
  63: 'Mäßiger Schneefall',
  65: 'Starker Schneefall',
  71: 'Leichter Schneefall',
  73: 'Mäßiger Schneefall',
  75: 'Starker Schneefall',
  80: 'Regenschauer',
  81: 'Starker Regenschauer',
  82: 'Sehr starker Regenschauer',
  95: 'Gewitter',
  96: 'Gewitter mit Hagel',
  99: 'Schweres Gewitter'
};

const MAX_OPTIONS = 8;
const DEFAULT_OPTIONS = ['Spaziergang', 'Filmabend', 'Etwas Neues', 'Gemütlich daheim'];
const WHEEL_COLORS = ['#e88da5', '#f2c34e', '#85cbb0', '#82aee3', '#c9ea63', '#f19a70', '#a8a0d4', '#91c4c0'];
const SPIN_DURATION_MS = 4900;

let options = [...DEFAULT_OPTIONS];
let wheelRotation = 0;
let isSpinning = false;
let selectedOption = '';
let mapInstance = null;
let stationMarker = null;
let blackjackBalance = 1000;
let blackjackBet = 0;
let blackjackDeck = [];
let playerHand = [];
let dealerHand = [];
let blackjackRoundActive = false;
let blackjackStatus = 'Setze Chips und starte eine Runde.';

function formatCurrency(value) {
  return Number(value).toLocaleString('de-CH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function formatDistance(valueInKm) {
  return `${valueInKm.toFixed(1)} km`;
}

function haversineDistance(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const earthRadiusKm = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) *
    Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * earthRadiusKm * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function loadCatImage() {
  const image = document.getElementById('cat-image');
  const placeholderText = document.getElementById('cat-placeholder-text');

  try {
    const response = await fetch('https://api.thecatapi.com/v1/images/search');
    if (!response.ok) {
      throw new Error('Cat API error');
    }

    const data = await response.json();
    const catUrl = data?.[0]?.url;
    if (!catUrl) {
      throw new Error('No image URL returned');
    }

    image.src = catUrl;
    image.hidden = false;
    placeholderText.hidden = true;
  } catch (error) {
    image.hidden = true;
    placeholderText.hidden = false;
    placeholderText.textContent = 'Katzenbild konnte nicht geladen werden.';
  }
}

async function loadBitcoinPrice() {
  const usdTarget = document.getElementById('bitcoin-usd');
  const chfTarget = document.getElementById('bitcoin-chf');

  try {
    const response = await fetch('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin&vs_currencies=usd,chf');
    if (!response.ok) {
      throw new Error('Bitcoin API error');
    }

    const data = await response.json();
    const usd = data?.bitcoin?.usd;
    const chf = data?.bitcoin?.chf;
    usdTarget.textContent = usd ? `$ ${formatCurrency(usd)}` : '--.--';
    chfTarget.textContent = chf ? formatCurrency(chf) : '--.--';
  } catch (error) {
    usdTarget.textContent = '--.--';
    chfTarget.textContent = '--.--';
  }
}

async function loadWeather() {
  const weatherIcon = document.getElementById('weather-icon');
  const weatherTemp = document.getElementById('weather-temp');
  const weatherDescription = document.getElementById('weather-description');

  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${WINT_LAT}&longitude=${WINT_LON}&current=temperature_2m,weather_code&timezone=Europe%2FBerlin`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('Weather API error');
    }

    const data = await response.json();
    const current = data?.current;
    const code = current?.weather_code;
    const temp = current?.temperature_2m;
    weatherIcon.textContent = code !== undefined ? weatherCodes[code] ? weatherCodes[code].slice(0, 2) : '--' : '--';
    weatherTemp.textContent = temp !== undefined ? `${temp.toFixed(1)} °C` : '-- °C';
    weatherDescription.textContent = code !== undefined ? (weatherCodes[code] || 'Wetterdaten nicht verfügbar') : 'Wetterdaten nicht verfügbar';
  } catch (error) {
    weatherIcon.textContent = '--';
    weatherTemp.textContent = '-- °C';
    weatherDescription.textContent = 'Wetterdaten nicht verfügbar';
  }
}

async function loadStations(center = { lat: WINT_LAT, lon: WINT_LON }, placeName = 'Winterthur') {
  const stationList = document.getElementById('station-list');
  const stationDescription = document.getElementById('station-description');
  stationDescription.textContent = `Die 5 nächstgelegenen Standorte bei ${placeName}`;

  try {
    const response = await fetch('https://data.geo.admin.ch/ch.bfe.ladestellen-elektromobilitaet/data/ch.bfe.ladestellen-elektromobilitaet.json');
    if (!response.ok) {
      throw new Error('Switzerland station API error');
    }

    const data = await response.json();
    const records = data?.EVSEData?.[0]?.EVSEDataRecord ?? [];
    const stationsByLocation = new Map();

    records.forEach((station) => {
      const googleCoordinates = station?.GeoCoordinates?.Google;
      if (!googleCoordinates) {
        return;
      }

      const [latStr, lonStr] = googleCoordinates.split(' ');
      const lat = Number(latStr);
      const lon = Number(lonStr);
      if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
        return;
      }

      const locationKey = `${lat.toFixed(5)},${lon.toFixed(5)}`;
      if (!stationsByLocation.has(locationKey)) {
        stationsByLocation.set(locationKey, {
          name: station?.ChargingStationNames?.[0]?.value || 'Unbenannte Station',
          distanceKm: haversineDistance(center.lat, center.lon, lat, lon),
          lat,
          lon
        });
      }
    });

    const nearbyStations = [...stationsByLocation.values()]
      .sort((a, b) => a.distanceKm - b.distanceKm)
      .slice(0, 5);

    if (nearbyStations.length) {
      stationList.replaceChildren(...nearbyStations.map((station) => {
        const listItem = document.createElement('li');
        const stationButton = document.createElement('button');
        const name = document.createElement('span');
        const distance = document.createElement('span');
        stationButton.type = 'button';
        stationButton.className = 'station-link';
        stationButton.dataset.lat = station.lat;
        stationButton.dataset.lon = station.lon;
        stationButton.dataset.name = station.name;
        stationButton.setAttribute('aria-label', `Auf Karte anzeigen: ${station.name}`);
        name.textContent = station.name;
        distance.textContent = formatDistance(station.distanceKm);
        stationButton.append(name, distance);
        listItem.append(stationButton);
        return listItem;
      }));
    } else {
      stationList.innerHTML = '<li><span>Keine Stationen gefunden</span><span>--</span></li>';
    }
  } catch (error) {
    stationList.innerHTML = '<li><span>Stationen konnten nicht geladen werden</span><span>--</span></li>';
  }
}

async function searchStationsByPostalCode(event) {
  event.preventDefault();
  const postalCode = document.getElementById('postal-code-input').value.trim();
  const stationList = document.getElementById('station-list');
  const stationDescription = document.getElementById('station-description');

  if (!/^\d{4}$/.test(postalCode)) {
    stationDescription.textContent = 'Bitte eine gültige vierstellige Schweizer PLZ eingeben.';
    stationList.innerHTML = '<li><span>Bitte eine vierstellige Schweizer PLZ eingeben.</span><span>--</span></li>';
    return;
  }

  stationDescription.textContent = `Suche nach Standorten bei PLZ ${postalCode} ...`;
  try {
    const url = `https://api3.geo.admin.ch/rest/services/ech/SearchServer?searchText=${postalCode}&type=locations&origins=zipcode&limit=5`;
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('Postal code search error');
    }

    const data = await response.json();
    const result = data.results?.find((item) => item.attrs?.origin === 'zipcode' && item.attrs?.detail === postalCode);
    if (!result) {
      stationDescription.textContent = `Keine gültigen Standorte für PLZ ${postalCode} gefunden.`;
      stationList.innerHTML = '<li><span>Diese PLZ wurde nicht gefunden.</span><span>--</span></li>';
      return;
    }

    await loadStations({ lat: result.attrs.lat, lon: result.attrs.lon }, `PLZ ${postalCode}`);
  } catch (error) {
    stationDescription.textContent = 'Die Suche ist momentan nicht verfügbar.';
    stationList.innerHTML = '<li><span>PLZ-Suche fehlgeschlagen. Bitte später erneut versuchen.</span><span>--</span></li>';
  }
}

function initMap() {
  const mapElement = document.getElementById('map');
  if (!mapElement || typeof window.L === 'undefined') {
    return;
  }

  if (mapInstance) {
    mapInstance.invalidateSize();
    return mapInstance;
  }

  mapInstance = window.L.map('map', {
    zoomControl: true,
    attributionControl: true
  }).setView([WINT_LAT, WINT_LON], 12);

  window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
    maxZoom: 20,
    attribution: 'Tiles &copy; Esri'
  }).addTo(mapInstance);

  stationMarker = window.L.marker([WINT_LAT, WINT_LON]).addTo(mapInstance)
    .bindPopup('Winterthur, Schweiz');
  return mapInstance;
}

function showStationOnMap(event) {
  const stationButton = event.target.closest('.station-link');
  if (!stationButton) {
    return;
  }

  const lat = Number(stationButton.dataset.lat);
  const lon = Number(stationButton.dataset.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
    return;
  }

  initMap();
  mapInstance.flyTo([lat, lon], 16);
  const popupContent = document.createElement('span');
  popupContent.textContent = stationButton.dataset.name;
  stationMarker.setLatLng([lat, lon])
    .bindPopup(popupContent, { autoPan: false })
    .openPopup();
}

function createBlackjackDeck() {
  const suits = ['♠', '♥', '♦', '♣'];
  const ranks = [
    { label: '2', value: 2 }, { label: '3', value: 3 },
    { label: '4', value: 4 }, { label: '5', value: 5 },
    { label: '6', value: 6 }, { label: '7', value: 7 },
    { label: '8', value: 8 }, { label: '9', value: 9 },
    { label: '10', value: 10 }, { label: 'B', value: 10 },
    { label: 'D', value: 10 }, { label: 'K', value: 10 },
    { label: 'A', value: 11 }
  ];
  const deck = suits.flatMap((suit) => ranks.map((rank) => ({ ...rank, suit })));

  for (let index = deck.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [deck[index], deck[swapIndex]] = [deck[swapIndex], deck[index]];
  }

  return deck;
}

function drawBlackjackCard(hand) {
  if (blackjackDeck.length === 0) {
    blackjackDeck = createBlackjackDeck();
  }
  hand.push(blackjackDeck.pop());
}

function getBlackjackScore(hand) {
  let score = hand.reduce((total, card) => total + card.value, 0);
  let aces = hand.filter((card) => card.label === 'A').length;

  while (score > 21 && aces > 0) {
    score -= 10;
    aces -= 1;
  }

  return score;
}

function renderBlackjackHand(elementId, hand, hideHoleCard = false) {
  const handElement = document.getElementById(elementId);
  handElement.replaceChildren();

  hand.forEach((card, index) => {
    const cardElement = document.createElement('div');
    if (hideHoleCard && index === 1) {
      cardElement.className = 'playing-card card-back';
      cardElement.textContent = '✦';
    } else {
      const rank = document.createElement('span');
      const suit = document.createElement('span');
      const isRed = card.suit === '♥' || card.suit === '♦';
      cardElement.className = `playing-card${isRed ? ' red-suit' : ''}`;
      rank.textContent = card.label;
      suit.textContent = card.suit;
      cardElement.append(rank, suit);
    }
    handElement.append(cardElement);
  });
}

function renderBlackjack() {
  const balanceElement = document.getElementById('blackjack-balance');
  const betInput = document.getElementById('blackjack-bet');
  const dealButton = document.getElementById('blackjack-deal');
  const hitButton = document.getElementById('blackjack-hit');
  const standButton = document.getElementById('blackjack-stand');
  const doubleButton = document.getElementById('blackjack-double');
  const message = document.getElementById('blackjack-message');
  const playerScore = getBlackjackScore(playerHand);
  const dealerVisibleHand = blackjackRoundActive ? dealerHand.slice(0, 1) : dealerHand;
  const dealerVisibleScore = getBlackjackScore(dealerVisibleHand);

  balanceElement.textContent = blackjackBalance.toLocaleString('de-CH');
  betInput.max = blackjackBalance;
  betInput.disabled = blackjackRoundActive;
  dealButton.disabled = blackjackRoundActive || blackjackBalance < 10;
  hitButton.disabled = !blackjackRoundActive;
  standButton.disabled = !blackjackRoundActive;
  doubleButton.disabled = !blackjackRoundActive || playerHand.length !== 2 || blackjackBalance < blackjackBet;
  message.textContent = blackjackStatus;
  document.getElementById('player-score').textContent = playerHand.length ? `Punkte: ${playerScore}` : 'Punkte: --';
  document.getElementById('dealer-score').textContent = dealerHand.length
    ? blackjackRoundActive ? `Punkte: ${dealerVisibleScore} + ?` : `Punkte: ${getBlackjackScore(dealerHand)}`
    : 'Punkte: --';
  renderBlackjackHand('player-cards', playerHand);
  renderBlackjackHand('dealer-cards', dealerHand, blackjackRoundActive);
}

function finishBlackjack(result) {
  blackjackRoundActive = false;

  if (result === 'blackjack') {
    blackjackBalance += blackjackBet * 2.5;
    blackjackStatus = `Blackjack! Du gewinnst ${blackjackBet * 1.5} Chips.`;
  } else if (result === 'win') {
    blackjackBalance += blackjackBet * 2;
    blackjackStatus = `Runde gewonnen! ${blackjackBet} Chips Gewinn.`;
  } else if (result === 'push') {
    blackjackBalance += blackjackBet;
    blackjackStatus = 'Unentschieden. Dein Einsatz kommt zurück.';
  } else if (result === 'bust') {
    blackjackStatus = 'Über 21. Diese Runde geht an den Dealer.';
  } else {
    blackjackStatus = 'Der Dealer gewinnt diese Runde.';
  }

  renderBlackjack();
}

function dealerPlays() {
  while (getBlackjackScore(dealerHand) < 17) {
    drawBlackjackCard(dealerHand);
  }

  const playerScore = getBlackjackScore(playerHand);
  const dealerScore = getBlackjackScore(dealerHand);
  if (dealerScore > 21 || playerScore > dealerScore) {
    finishBlackjack('win');
  } else if (playerScore === dealerScore) {
    finishBlackjack('push');
  } else {
    finishBlackjack('lose');
  }
}

function startBlackjackRound() {
  const betInput = document.getElementById('blackjack-bet');
  const bet = Number(betInput.value);

  if (!Number.isInteger(bet) || bet < 10 || bet % 10 !== 0 || bet > blackjackBalance) {
    blackjackStatus = `Einsatz in 10er-Schritten wählen (10 bis ${blackjackBalance} Chips).`;
    renderBlackjack();
    return;
  }

  blackjackBet = bet;
  blackjackBalance -= blackjackBet;
  blackjackDeck = createBlackjackDeck();
  playerHand = [];
  dealerHand = [];
  drawBlackjackCard(playerHand);
  drawBlackjackCard(dealerHand);
  drawBlackjackCard(playerHand);
  drawBlackjackCard(dealerHand);
  blackjackRoundActive = true;
  blackjackStatus = 'Du bist dran: Karte ziehen, stehen bleiben oder verdoppeln.';

  const playerBlackjack = getBlackjackScore(playerHand) === 21;
  const dealerBlackjack = getBlackjackScore(dealerHand) === 21;
  if (playerBlackjack && dealerBlackjack) {
    finishBlackjack('push');
  } else if (playerBlackjack) {
    finishBlackjack('blackjack');
  } else if (dealerBlackjack) {
    finishBlackjack('lose');
  } else {
    renderBlackjack();
  }
}

function hitBlackjack() {
  if (!blackjackRoundActive) {
    return;
  }

  drawBlackjackCard(playerHand);
  const score = getBlackjackScore(playerHand);
  if (score > 21) {
    finishBlackjack('bust');
  } else if (score === 21) {
    dealerPlays();
  } else {
    blackjackStatus = `Du hast ${score} Punkte. Noch eine Karte?`;
    renderBlackjack();
  }
}

function doubleBlackjack() {
  if (!blackjackRoundActive || playerHand.length !== 2 || blackjackBalance < blackjackBet) {
    return;
  }

  blackjackBalance -= blackjackBet;
  blackjackBet *= 2;
  drawBlackjackCard(playerHand);
  if (getBlackjackScore(playerHand) > 21) {
    finishBlackjack('bust');
  } else {
    dealerPlays();
  }
}

function resetBlackjackBalance() {
  if (blackjackRoundActive) {
    return;
  }

  blackjackBalance = 1000;
  blackjackBet = 0;
  playerHand = [];
  dealerHand = [];
  blackjackStatus = 'Dein Konto ist wieder bei 1’000 Spielchips.';
  renderBlackjack();
}

function renderWheel() {
  const wheel = document.getElementById('wheel');
  const wheelLabels = document.getElementById('wheel-labels');
  const wheelEmpty = document.getElementById('wheel-empty');
  wheelLabels.replaceChildren();
  wheelEmpty.hidden = options.length > 0;

  if (options.length === 0) {
    wheel.style.background = '#e4e9e2';
    return;
  }

  const segmentAngle = 360 / options.length;
  const segments = options.map((option, index) => {
    const startAngle = index * segmentAngle;
    const endAngle = (index + 1) * segmentAngle;
    return `${WHEEL_COLORS[index]} ${startAngle}deg ${endAngle}deg`;
  });
  wheel.style.background = `conic-gradient(${segments.join(', ')})`;

  const center = wheel.clientWidth / 2;
  const labelRadius = center * 0.62;
  options.forEach((option, index) => {
    const middleAngle = (index + 0.5) * segmentAngle - 90;
    const angleInRadians = (middleAngle * Math.PI) / 180;
    const label = document.createElement('span');
    label.className = 'wheel-label';
    label.textContent = option;
    label.style.left = `${center + Math.cos(angleInRadians) * labelRadius}px`;
    label.style.top = `${center + Math.sin(angleInRadians) * labelRadius}px`;
    label.style.setProperty('--counter-rotation', `${-wheelRotation}deg`);
    wheelLabels.append(label);
  });
}

function renderOptions() {
  const optionsList = document.getElementById('options-list');
  const optionInput = document.getElementById('option-input');
  const addButton = document.getElementById('add-button');
  const spinButton = document.getElementById('spin-button');
  const optionCount = document.getElementById('option-count');
  const inputHint = document.getElementById('input-hint');
  optionsList.replaceChildren();
  optionCount.textContent = `${options.length} / ${MAX_OPTIONS}`;

  options.forEach((option, index) => {
    const item = document.createElement('li');
    const name = document.createElement('span');
    const removeButton = document.createElement('button');
    item.className = 'option-item';
    name.className = 'option-name';
    name.textContent = option;
    removeButton.className = 'remove-button';
    removeButton.type = 'button';
    removeButton.dataset.index = index;
    removeButton.setAttribute('aria-label', `Entferne ${option}`);
    removeButton.textContent = '×';
    removeButton.disabled = isSpinning;
    item.append(name, removeButton);
    optionsList.append(item);
  });

  if (options.length === 0) {
    const emptyMessage = document.createElement('li');
    emptyMessage.className = 'empty-options';
    emptyMessage.textContent = 'Noch keine Ideen. Schreib deine erste auf!';
    optionsList.append(emptyMessage);
  }

  optionInput.disabled = isSpinning || options.length >= MAX_OPTIONS;
  addButton.disabled = isSpinning || options.length >= MAX_OPTIONS;
  spinButton.disabled = isSpinning || options.length < 2;
  inputHint.textContent = options.length >= MAX_OPTIONS
    ? 'Das Rad ist voll. Entferne zuerst eine Idee.'
    : 'Bis zu 8 Ideen. Zum Entfernen auf das Kreuz tippen.';
  renderWheel();
}

function addOption(event) {
  event.preventDefault();
  const optionInput = document.getElementById('option-input');
  const resultMessage = document.getElementById('result-message');
  const newOption = optionInput.value.trim();
  if (!newOption || isSpinning || options.length >= MAX_OPTIONS) {
    return;
  }

  options.push(newOption);
  optionInput.value = '';
  resultMessage.classList.remove('has-result');
  resultMessage.textContent = `„${newOption}“ ist dabei. Was noch?`;
  renderOptions();
  optionInput.focus();
}

function removeOption(event) {
  const removeButton = event.target.closest('.remove-button');
  if (!removeButton || isSpinning) {
    return;
  }

  const resultMessage = document.getElementById('result-message');
  const removedOption = options.splice(Number(removeButton.dataset.index), 1)[0];
  resultMessage.classList.remove('has-result');
  resultMessage.textContent = removedOption
    ? `„${removedOption}“ wurde entfernt.`
    : 'Deine Auswahl wurde aktualisiert.';
  renderOptions();
}

function finishSpin() {
  isSpinning = false;
  const resultMessage = document.getElementById('result-message');
  resultMessage.classList.add('has-result');
  resultMessage.textContent = `Es wird: ${selectedOption}!`;
  renderOptions();
}

function spinWheel() {
  if (isSpinning || options.length < 2) {
    return;
  }

  isSpinning = true;
  const selectedIndex = Math.floor(Math.random() * options.length);
  selectedOption = options[selectedIndex];
  const resultMessage = document.getElementById('result-message');
  resultMessage.classList.remove('has-result');
  resultMessage.textContent = 'Das Rad dreht ...';
  renderOptions();

  const segmentAngle = 360 / options.length;
  const segmentMiddle = (selectedIndex + 0.5) * segmentAngle;
  const correction = (360 - ((wheelRotation + segmentMiddle) % 360)) % 360;
  wheelRotation += 360 * 5 + correction;
  document.querySelectorAll('#wheel-labels .wheel-label').forEach((label) => {
    label.style.setProperty('--counter-rotation', `${-wheelRotation}deg`);
  });
  document.getElementById('wheel').style.transform = `rotate(${wheelRotation}deg)`;

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.setTimeout(finishSpin, reducedMotion ? 50 : SPIN_DURATION_MS);
}

function restoreExamples() {
  if (isSpinning) {
    return;
  }

  options = [...DEFAULT_OPTIONS];
  const resultMessage = document.getElementById('result-message');
  resultMessage.classList.remove('has-result');
  resultMessage.textContent = 'Beispiele geladen. Das Rad ist bereit.';
  renderOptions();
}

function bindEvents() {
  document.getElementById('cat-button').addEventListener('click', loadCatImage);
  document.getElementById('bitcoin-button').addEventListener('click', loadBitcoinPrice);
  document.getElementById('weather-button').addEventListener('click', loadWeather);
  document.getElementById('stations-button').addEventListener('click', loadStations);
  document.getElementById('postal-code-form').addEventListener('submit', searchStationsByPostalCode);
  document.getElementById('station-list').addEventListener('click', showStationOnMap);
  document.getElementById('map-button').addEventListener('click', initMap);
  document.getElementById('option-form').addEventListener('submit', addOption);
  document.getElementById('options-list').addEventListener('click', removeOption);
  document.getElementById('spin-button').addEventListener('click', spinWheel);
  document.getElementById('reset-button').addEventListener('click', restoreExamples);
  document.getElementById('blackjack-deal').addEventListener('click', startBlackjackRound);
  document.getElementById('blackjack-hit').addEventListener('click', hitBlackjack);
  document.getElementById('blackjack-stand').addEventListener('click', dealerPlays);
  document.getElementById('blackjack-double').addEventListener('click', doubleBlackjack);
  document.getElementById('blackjack-reset').addEventListener('click', resetBlackjackBalance);
  window.addEventListener('resize', renderWheel);
  renderBlackjack();
}

document.addEventListener('DOMContentLoaded', () => {
  bindEvents();
  initMap();
  renderOptions();
  loadCatImage();
  loadBitcoinPrice();
  loadWeather();
  loadStations();
});
