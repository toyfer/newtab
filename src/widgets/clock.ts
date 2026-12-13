// clock.ts — HH:MM clock, Japanese date, time-of-day greeting.
// Updates once per minute, aligned to the minute boundary.

import type { Widget } from './registry';

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土'];

function greetingFor(hour: number): string {
  if (hour >= 5 && hour < 11) return 'おはようございます';
  if (hour >= 11 && hour < 17) return 'こんにちは';
  return 'こんばんは';
}

export const clockWidget: Widget = {
  id: 'clock',
  title: '時計',
  mount(el) {
    const greeting = document.createElement('p');
    greeting.className = 'greeting';
    const clock = document.createElement('p');
    clock.className = 'clock';
    const date = document.createElement('p');
    date.className = 'date';
    el.append(greeting, clock, date);

    const render = () => {
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      clock.textContent = `${hh}:${mm}`;
      date.textContent = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日（${WEEKDAYS[now.getDay()]}）`;
      greeting.textContent = greetingFor(now.getHours());
    };

    render();
    // Align the first tick to the next minute boundary, then every minute.
    const msToNextMinute = 60000 - (Date.now() % 60000) + 50;
    let interval: number | undefined;
    const timeout = window.setTimeout(() => {
      render();
      interval = window.setInterval(render, 60000);
    }, msToNextMinute);
    // No teardown API in the registry yet; keep handles referenced.
    void timeout; void interval;
  },
};

export default clockWidget;
