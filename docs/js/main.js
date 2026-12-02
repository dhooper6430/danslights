const currentSeason = 2026;
const day = 24 * 60 * 60 * 1000;
const perthTime = {timeZone: 'Australia/Perth'};
const readingTime = new Intl.DateTimeFormat('en-AU', {
    ...perthTime, dateStyle: 'medium', timeStyle: 'short'
});
const dayLabel = new Intl.DateTimeFormat('en-AU', {...perthTime, day: 'numeric', month: 'short'});
const hourLabel = new Intl.DateTimeFormat('en-AU', {...perthTime, hour: '2-digit', minute: '2-digit'});
let chart;

function getSeasonReadings(readings, season) {
    // Christmas season spans November through January in Perth (UTC+8).
    const start = Date.UTC(season, 10, 1, -8);
    const end = Date.UTC(season + 1, 1, 1, -8);
    return readings.filter(({timestamp}) => timestamp >= start && timestamp < end);
}

function calculateStats(readings, referenceTime) {
    let est24h = 0;
    let peak24h = 0;
    let est7d = 0;
    let estTotal = 0;
    let previousCount = 0;

    for (const {timestamp, value} of readings) {
        const age = referenceTime - timestamp;
        const arrivals = Math.max(0, value - previousCount);
        previousCount = value;
        estTotal += arrivals;
        if (age <= 7 * day) est7d += arrivals;
        if (age <= day) {
            est24h += arrivals;
            peak24h = Math.max(peak24h, value);
        }
    }
    return {'stat-24h': est24h, 'stat-peak': peak24h, 'stat-7d': est7d, 'stat-total': estTotal};
}

function showSeason(readings, season) {
    const archive = season < currentSeason;
    const now = Date.now();
    const seasonReadings = getSeasonReadings(readings, season).filter(({timestamp}) => timestamp <= now);
    const latest = seasonReadings.at(-1)?.timestamp;
    const referenceTime = archive ? latest : now;
    const recent = seasonReadings.filter(({timestamp}) => timestamp >= referenceTime - day);
    const visibleReadings = archive ? seasonReadings : recent;
    const stats = calculateStats(seasonReadings, referenceTime);

    document.getElementById('activity-status').textContent = latest === undefined
        ? `No readings recorded for the ${season} Christmas season.`
        : archive
            ? `Season archive · 24h and 7d stats end at the last reading, ${readingTime.format(latest)} Perth time.`
            : `Last reading ${readingTime.format(latest)} Perth time · Chart shows the past 24 hours.`;

    for (const [id, value] of Object.entries(stats)) {
        document.getElementById(id).textContent = latest === undefined ? '–' : value.toLocaleString('en-AU');
    }

    chart?.destroy();
    chart = undefined;
    const message = document.getElementById('chart-message');
    message.textContent = 'No readings in the past 24 hours.';
    message.hidden = archive || latest === undefined || visibleReadings.length > 0;
    document.getElementById('chart-container').hidden = visibleReadings.length === 0;
    if (visibleReadings.length) renderChart(visibleReadings, archive, now);
}

async function fetchDataAndRenderChart() {
    const sheetId = '2PACX-1vQ-Dy_54CZsn92P8-bLwcPLwlBNckYe8do8Um21aLFIaof3jfN8G7V_FMHnc1b3Rb7vc5mNhUOqBuQD';
    const csvUrl = `https://docs.google.com/spreadsheets/d/e/${sheetId}/pub?gid=0&single=true&output=csv`;

    try {
        const response = await fetch(csvUrl, {cache: 'no-store'});
        if (!response.ok) throw new Error(`CSV request failed with HTTP ${response.status}`);
        const {data} = Papa.parse(await response.text(), {dynamicTyping: true, skipEmptyLines: true});
        const readings = data
            .filter(([time, value]) => Number.isFinite(time) && Number.isInteger(value) && value >= 0)
            .map(([time, value]) => ({timestamp: time * 1000, value}))
            .sort((a, b) => a.timestamp - b.timestamp);
        const selector = document.getElementById('season');
        const updateSeason = () => showSeason(readings, Number(selector.value));
        updateSeason();
        selector.addEventListener('change', updateSeason);
        selector.disabled = false;
    } catch (error) {
        console.error('Error fetching visitor readings:', error);
        document.getElementById('activity-status').textContent = 'Unable to load visitor readings.';
    }
}

function renderChart(readings, archive, now) {
    const ctx = document.getElementById('visitorChart').getContext('2d');
    const first = readings[0].timestamp;
    const last = readings.at(-1).timestamp;
    const hour = 60 * 60 * 1000;
    const showDates = archive && last - first >= day;
    const start = archive ? first : now - day;
    const end = archive ? Math.max(last, first + hour) : now;

    chart = new Chart(ctx, {
        type: 'line',
        data: {
            datasets: [{
                label: 'Visitors Detected',
                data: readings.map(({timestamp, value}) => ({x: timestamp, y: value})),
                segment: {
                    borderColor: context => context.p1.parsed.x - context.p0.parsed.x > 5 * 60_000
                        ? 'transparent' : undefined
                },
                borderColor: '#00b0ff', // Sky Blue
                backgroundColor: '#00b0ff',
                borderWidth: 1, // Thinner line
                pointRadius: readings.length === 1 ? 4 : 0,
                pointHoverRadius: 6,
                fill: false,
                tension: 0.4 
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: {
                mode: 'index',
                intersect: false,
            },
            plugins: {
                legend: {
                    display: false // Hide legend for clean look
                },
                tooltip: {
                    backgroundColor: 'rgba(30, 30, 30, 0.9)',
                    titleColor: '#fff',
                    bodyColor: '#a0a0a0',
                    borderColor: '#333',
                    borderWidth: 1,
                    displayColors: false,
                    callbacks: {
                        title: function(context) {
                            return readingTime.format(context[0].parsed.x);
                        }
                    }
                }
            },
            scales: {
                x: {
                    type: 'time',
                    position: 'bottom',
                    min: start,
                    max: end,
                    title: {
                        display: true,
                        text: showDates ? 'Date (Perth time)' : 'Time (Perth time)',
                        color: '#c0c0c0'
                    },
                    time: {
                        unit: showDates ? 'day' : 'hour'
                    },
                    grid: {
                        display: false,
                        borderColor: '#333'
                    },
                    ticks: {
                        source: 'auto',
                        color: '#c0c0c0',
                        maxTicksLimit: 8,
                        maxRotation: 0,
                        callback: timestamp => (showDates ? dayLabel : hourLabel).format(timestamp)
                    }
                },
                y: {
                    beginAtZero: true,
                    grid: {
                        color: '#333',
                        borderDash: [5, 5]
                    },
                    ticks: {
                        color: '#a0a0a0'
                    }
                }
            }
        }
    });
}

document.addEventListener('DOMContentLoaded', fetchDataAndRenderChart);
