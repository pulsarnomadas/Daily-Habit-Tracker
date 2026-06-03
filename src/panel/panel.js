/* Daily Habits webview. Plain browser JS (no bundling): renders the four views
   and talks to the plugin via webviewApi.postMessage. The plugin owns storage
   (note-level userData); this file only renders state and computes aggregates. */

(function () {
	'use strict';

	var COLORS = ['#2e7d32', '#1565c0', '#ad1457', '#ef6c00', '#6a1b9a', '#00838f', '#c62828', '#558b2f'];

	var state = { habits: [], checks: {}, today: isoToday(), firstDayOfWeek: 1, locale: 'en-US' };
	var view = 'week'; // week | month | year | overview

	// ---------------------------------------------------------------- utils
	function isoToday() {
		var d = new Date();
		return fmt(d);
	}
	function pad(n) { return (n < 10 ? '0' : '') + n; }
	function fmt(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
	function parseISO(s) { var p = s.split('-'); return new Date(+p[0], +p[1] - 1, +p[2]); }
	function todayDate() { return parseISO(state.today); }

	function el(tag, attrs, children) {
		var n = document.createElement(tag);
		if (attrs) {
			Object.keys(attrs).forEach(function (k) {
				if (k === 'class') n.className = attrs[k];
				else if (k === 'text') n.textContent = attrs[k];
				else if (k === 'html') n.innerHTML = attrs[k];
				else if (k.indexOf('on') === 0 && typeof attrs[k] === 'function') n.addEventListener(k.slice(2), attrs[k]);
				else if (k === 'style' && typeof attrs[k] === 'object') Object.assign(n.style, attrs[k]);
				else if (attrs[k] != null) n.setAttribute(k, attrs[k]);
			});
		}
		(children || []).forEach(function (c) {
			if (c == null) return;
			n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
		});
		return n;
	}

	function checksFor(habitId) { return state.checks[habitId] || {}; }
	function isChecked(habitId, isoDate) { return !!checksFor(habitId)[isoDate]; }

	function startOfWeek(date) {
		var d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
		var diff = (d.getDay() - state.firstDayOfWeek + 7) % 7;
		d.setDate(d.getDate() - diff);
		return d;
	}
	function addDays(date, n) { var d = new Date(date); d.setDate(d.getDate() + n); return d; }
	function weekDates(ref) { var s = startOfWeek(ref); var out = []; for (var i = 0; i < 7; i++) out.push(addDays(s, i)); return out; }
	function monthDates(year, month) {
		var out = []; var n = new Date(year, month + 1, 0).getDate();
		for (var d = 1; d <= n; d++) out.push(new Date(year, month, d));
		return out;
	}
	function countInDates(habitId, dates) {
		var c = 0; for (var i = 0; i < dates.length; i++) if (isChecked(habitId, fmt(dates[i]))) c++;
		return c;
	}

	// Current-period progress for a habit, based on its own target period.
	function periodProgress(habit) {
		var today = todayDate();
		var dates, label;
		if (habit.target.period === 'month') { dates = monthDates(today.getFullYear(), today.getMonth()); label = 'this month'; }
		else { dates = weekDates(today); label = 'this week'; }
		var count = countInDates(habit.id, dates);
		return { count: count, target: habit.target.count, achieved: count >= habit.target.count, label: label };
	}

	function dtf(opts) { try { return new Intl.DateTimeFormat(state.locale, opts); } catch (e) { return new Intl.DateTimeFormat('en-US', opts); } }

	// ---------------------------------------------------------------- messaging
	function send(msg) {
		return webviewApi.postMessage(msg).then(function (newState) {
			if (newState && newState.habits) { state = newState; render(); }
			return newState;
		});
	}
	function toggleCheck(habitId, isoDate) {
		var next = !isChecked(habitId, isoDate);
		// optimistic update
		if (!state.checks[habitId]) state.checks[habitId] = {};
		if (next) state.checks[habitId][isoDate] = true; else delete state.checks[habitId][isoDate];
		render();
		send({ type: 'toggleCheck', habitId: habitId, date: isoDate, value: next });
	}

	function uuid() {
		if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
		return 'h-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);
	}

	// ---------------------------------------------------------------- shared bits
	function swatch(color) { return el('span', { class: 'dh-swatch', style: { background: color || COLORS[0] } }); }
	// Checkmark shown to the right of a habit name when its configured goal for
	// the current period (per-week or per-month) has been reached.
	function achievedMark(habit) {
		var p = periodProgress(habit);
		if (!p.achieved) return null;
		return el('span', { class: 'dh-namecheck', title: 'Goal reached: ' + p.count + '/' + p.target + ' ' + p.label, text: '✓' });
	}
	function habitName(habit) {
		return el('div', { class: 'dh-habitname' }, [
			swatch(habit.color),
			el('span', { class: 'dh-habitlabel', text: habit.name }),
			achievedMark(habit),
		]);
	}
	function habitNameCell(habit) {
		return el('td', { class: 'dh-habitcol' }, [habitName(habit)]);
	}
	function checkCell(habit, date) {
		var iso = fmt(date);
		var on = isChecked(habit.id, iso);
		var isToday = iso === state.today;
		var box = el('span', { class: 'dh-check' + (on ? ' on' : '') , style: on ? { background: habit.color || COLORS[0] } : null, text: on ? '✓' : '' });
		return el('td', {
			class: 'dh-cell' + (isToday ? ' dh-today' : ''),
			title: iso,
			onclick: function () { toggleCheck(habit.id, iso); },
		}, [box]);
	}

	// Weekday labels (long/short/narrow) ordered from the locale's first day of
	// week. The view shows the widest form that fits via CSS media queries.
	function weekdayLabels() {
		var base = startOfWeek(todayDate());
		var lf = dtf({ weekday: 'long' }), sf = dtf({ weekday: 'short' }), nf = dtf({ weekday: 'narrow' });
		var out = [];
		for (var i = 0; i < 7; i++) {
			var d = addDays(base, i);
			out.push({ long: lf.format(d), short: sf.format(d), narrow: nf.format(d) });
		}
		return out;
	}

	// Printable-style header: "HABIT TRACKER" on the left, meta (week of / month) on the right.
	function trackerHead(metaTop, metaSub) {
		return el('div', { class: 'dh-tracker-head' }, [
			el('div', { class: 'dh-tracker-title', text: 'HABIT TRACKER' }),
			el('div', { class: 'dh-tracker-meta' }, [
				el('div', { text: metaTop }),
				metaSub ? el('div', { class: 'dh-tracker-sub', text: metaSub }) : null,
			]),
		]);
	}

	function monthSpanLabel(days) {
		var a = days[0], b = days[days.length - 1];
		if (a.getMonth() === b.getMonth()) return dtf({ month: 'long', year: 'numeric' }).format(a);
		return dtf({ month: 'long' }).format(a) + ' – ' + dtf({ month: 'long', year: 'numeric' }).format(b);
	}

	function smallActions(habit) {
		return el('div', { class: 'dh-rowactions' }, [
			el('button', { class: 'dh-icon-btn', title: 'Edit', text: '✎', onclick: function () { openHabitModal(habit); } }),
			el('button', { class: 'dh-icon-btn', title: 'Remove', text: '🗑', onclick: function () { confirmRemove(habit); } }),
		]);
	}

	// ---------------------------------------------------------------- views
	function renderWeek(container) {
		var ref = todayDate();
		var days = weekDates(ref);
		var weekOf = dtf({ month: 'short', day: 'numeric', year: 'numeric' }).format(days[0]);
		container.appendChild(trackerHead('WEEK OF: ' + weekOf, monthSpanLabel(days)));

		var labels = weekdayLabels();
		var head = el('tr', null, [el('th', { class: 'dh-habitcol dh-habithead', text: 'HABIT' })]);
		days.forEach(function (d, i) {
			head.appendChild(el('th', { class: 'dh-wdh' + (fmt(d) === state.today ? ' dh-today' : '') }, [
				el('span', { class: 'dh-wd-long', text: labels[i].long }),
				el('span', { class: 'dh-wd-short', text: labels[i].short }),
				el('span', { class: 'dh-wd-narrow', text: labels[i].narrow }),
			]));
		});
		head.appendChild(el('th', { class: 'dh-actcol', text: '' }));

		var body = [head];
		state.habits.forEach(function (h) {
			var row = el('tr', null, [habitNameCell(h)]);
			days.forEach(function (d) { row.appendChild(checkCell(h, d)); });
			row.appendChild(rowActions(h));
			body.push(row);
		});
		container.appendChild(el('div', { class: 'dh-scroll' }, [el('table', { class: 'dh-grid dh-tracker' }, body)]));
	}

	// Monthly view: same tracker look, but each habit's days flow and wrap to
	// fit the available width instead of a fixed calendar grid.
	function renderMonth(container) {
		var ref = todayDate();
		var y = ref.getFullYear(), m = ref.getMonth();
		var dates = monthDates(y, m);
		var monthLabel = dtf({ month: 'long', year: 'numeric' }).format(ref);
		container.appendChild(trackerHead(monthLabel.toUpperCase(), null));

		var table = el('div', { class: 'dh-mtable' });
		table.appendChild(el('div', { class: 'dh-mrow dh-mhead' }, [
			el('div', { class: 'dh-mname dh-habithead', text: 'HABIT' }),
			el('div', { class: 'dh-mdays-head', text: monthLabel.toUpperCase() }),
			el('div', { class: 'dh-mact' }),
		]));

		state.habits.forEach(function (h) {
			var daysWrap = el('div', { class: 'dh-mdays' });
			dates.forEach(function (d) {
				var iso = fmt(d);
				var on = isChecked(h.id, iso);
				daysWrap.appendChild(el('div', {
					class: 'dh-mday' + (on ? ' on' : '') + (iso === state.today ? ' today' : ''),
					title: iso,
					style: on ? { background: h.color || COLORS[0] } : null,
					text: '' + d.getDate(),
					onclick: (function (id, isoDate) { return function () { toggleCheck(id, isoDate); }; })(h.id, iso),
				}));
			});
			table.appendChild(el('div', { class: 'dh-mrow' }, [
				el('div', { class: 'dh-mname' }, [habitName(h)]),
				daysWrap,
				el('div', { class: 'dh-mact' }, [smallActions(h)]),
			]));
		});
		container.appendChild(table);
	}

	// Yearly view: one shared calendar per month. Each day shows a colored dot
	// per habit completed that day; a colour-code legend follows below.
	function yearMonth(year, m) {
		var monthFmt = dtf({ month: 'long' });
		var dates = monthDates(year, m);
		var narrow = weekdayLabels().map(function (l) { return l.narrow; });

		var dow = el('div', { class: 'dh-ycal dh-ydow' });
		narrow.forEach(function (lbl) { dow.appendChild(el('div', { class: 'dh-ydowcell', text: lbl })); });

		var grid = el('div', { class: 'dh-ycal' });
		var firstDow = (dates[0].getDay() - state.firstDayOfWeek + 7) % 7;
		for (var p = 0; p < firstDow; p++) grid.appendChild(el('div', { class: 'dh-yblank' }));
		dates.forEach(function (d) {
			var iso = fmt(d);
			var done = state.habits.filter(function (h) { return isChecked(h.id, iso); });
			var cell = el('div', {
				class: 'dh-yday' + (iso === state.today ? ' today' : ''),
				title: done.length ? iso + ': ' + done.map(function (h) { return h.name; }).join(', ') : iso,
			}, [el('div', { class: 'dh-ynum', text: '' + d.getDate() })]);
			if (done.length) {
				var dots = el('div', { class: 'dh-ydots' });
				done.forEach(function (h) { dots.appendChild(el('span', { class: 'dh-ydot', style: { background: h.color || COLORS[0] } })); });
				cell.appendChild(dots);
			}
			grid.appendChild(cell);
		});

		return el('div', { class: 'dh-ymonth' }, [
			el('div', { class: 'dh-ymonth-label', text: monthFmt.format(new Date(year, m, 1)) }),
			dow, grid,
		]);
	}

	function colorLegend() {
		var items = el('div', { class: 'dh-legend-items' });
		state.habits.forEach(function (h) {
			items.appendChild(el('div', { class: 'dh-legend-item' }, [swatch(h.color), el('span', { text: h.name })]));
		});
		return el('div', { class: 'dh-legend' }, [
			el('div', { class: 'dh-legend-title', text: 'Color codes' }),
			items,
		]);
	}

	function renderYear(container) {
		var ref = todayDate();
		var year = ref.getFullYear();
		container.appendChild(trackerHead('' + year, null));

		var grid = el('div', { class: 'dh-months-grid' });
		for (var m = 0; m < 12; m++) grid.appendChild(yearMonth(year, m));
		container.appendChild(grid);

		container.appendChild(colorLegend());
	}

	function renderOverview(container) {
		var today = state.today;
		var doneToday = state.habits.filter(function (h) { return isChecked(h.id, today); }).length;
		var total = state.habits.length;
		var summary = el('div', { class: 'dh-summary' }, [
			el('div', { class: 'big', text: doneToday + ' / ' + total }),
			el('div', { class: 'label', text: 'habits checked today' }),
		]);
		container.appendChild(summary);

		var cards = el('div', { class: 'dh-cards' });
		state.habits.forEach(function (h) {
			var p = periodProgress(h);
			var cur = currentStreak(h);
			var best = bestStreak(h);
			var totalChecks = Object.keys(checksFor(h.id)).length;
			cards.appendChild(el('div', { class: 'dh-card' }, [
				el('h4', null, [swatch(h.color), el('span', { text: h.name })]),
				stat('Goal', h.target.count + 'x / ' + h.target.period),
				stat('Progress', (p.achieved ? '✓ ' : '') + p.count + '/' + p.target + ' ' + p.label),
				stat('Current streak', cur + (cur === 1 ? ' day' : ' days')),
				stat('Best streak', best + (best === 1 ? ' day' : ' days')),
				stat('Total checks', '' + totalChecks),
			]));
		});
		container.appendChild(cards);
	}

	function stat(label, value) {
		return el('div', { class: 'dh-stat' }, [el('span', { class: 'label', text: label }), el('span', { text: value })]);
	}

	// ---------------------------------------------------------------- aggregates
	function monthAchieved(habit, year, month, dates) {
		var count = countInDates(habit.id, dates);
		if (habit.target.period === 'month') return count >= habit.target.count;
		// week-period habit: achieved if avg per week meets target across the month
		var weeks = Math.max(1, Math.round(dates.length / 7));
		return count >= habit.target.count * weeks;
	}
	function currentStreak(habit) {
		var d = todayDate();
		// allow the streak to count from yesterday if today isn't checked yet
		if (!isChecked(habit.id, fmt(d))) d = addDays(d, -1);
		var streak = 0;
		while (isChecked(habit.id, fmt(d))) { streak++; d = addDays(d, -1); }
		return streak;
	}
	function bestStreak(habit) {
		var dates = Object.keys(checksFor(habit.id)).sort();
		var best = 0, run = 0, prev = null;
		for (var i = 0; i < dates.length; i++) {
			var cur = parseISO(dates[i]);
			if (prev && (cur - prev) === 86400000) run++; else run = 1;
			if (run > best) best = run;
			prev = cur;
		}
		return best;
	}

	function rangeLabel(a, b) {
		var f = dtf({ month: 'short', day: 'numeric' });
		return f.format(a) + ' – ' + f.format(b) + ', ' + b.getFullYear();
	}

	// ---------------------------------------------------------------- row actions + modal
	function rowActions(habit) {
		return el('td', null, [el('div', { class: 'dh-rowactions' }, [
			el('button', { class: 'dh-icon-btn', title: 'Edit', text: '✎', onclick: function () { openHabitModal(habit); } }),
			el('button', { class: 'dh-icon-btn', title: 'Remove', text: '🗑', onclick: function () { confirmRemove(habit); } }),
		])]);
	}

	function openHabitModal(habit) {
		var isEdit = !!habit;
		var name = isEdit ? habit.name : '';
		var period = isEdit ? habit.target.period : 'week';
		var count = isEdit ? habit.target.count : 1;
		var color = isEdit ? (habit.color || COLORS[0]) : COLORS[state.habits.length % COLORS.length];

		var nameInput = el('input', { type: 'text', value: name, placeholder: 'e.g. Exercise' });
		var countInput = el('input', { type: 'number', min: '1', value: '' + count });
		var periodSelect = el('select', null, [
			el('option', { value: 'week', text: 'per week' }),
			el('option', { value: 'month', text: 'per month' }),
		]);
		periodSelect.value = period;

		var swatches = el('div', { class: 'dh-swatches' });
		COLORS.forEach(function (c) {
			var s = el('div', { class: 'dh-swatch-pick' + (c === color ? ' sel' : ''), style: { background: c } });
			s.addEventListener('click', function () {
				color = c;
				Array.prototype.forEach.call(swatches.children, function (ch) { ch.classList.remove('sel'); });
				s.classList.add('sel');
			});
			swatches.appendChild(s);
		});

		var backdrop = el('div', { class: 'dh-modal-backdrop' });
		function close() { document.body.removeChild(backdrop); }

		var modal = el('div', { class: 'dh-modal' }, [
			el('h3', { text: isEdit ? 'Edit habit' : 'New habit' }),
			el('div', { class: 'dh-field' }, [el('label', { text: 'Name' }), nameInput]),
			el('div', { class: 'dh-field' }, [el('label', { text: 'Goal' }),
				el('div', { class: 'dh-freq' }, [countInput, periodSelect])]),
			el('div', { class: 'dh-field' }, [el('label', { text: 'Color' }), swatches]),
			el('div', { class: 'dh-modal-actions' }, [
				el('button', { class: 'dh-btn', text: 'Cancel', onclick: close }),
				el('button', {
					class: 'dh-btn primary', text: isEdit ? 'Save' : 'Add',
					onclick: function () {
						var nm = nameInput.value.trim();
						if (!nm) { nameInput.focus(); return; }
						var cnt = Math.max(1, parseInt(countInput.value, 10) || 1);
						var target = { period: periodSelect.value, count: cnt };
						if (isEdit) send({ type: 'updateHabit', id: habit.id, patch: { name: nm, target: target, color: color } });
						else send({ type: 'addHabit', habit: { id: uuid(), name: nm, color: color, order: state.habits.length, createdAt: new Date().toISOString(), target: target } });
						close();
					},
				}),
			]),
		]);
		backdrop.appendChild(modal);
		backdrop.addEventListener('click', function (e) { if (e.target === backdrop) close(); });
		document.body.appendChild(backdrop);
		nameInput.focus();
	}

	function confirmRemove(habit) {
		var backdrop = el('div', { class: 'dh-modal-backdrop' });
		function close() { document.body.removeChild(backdrop); }
		var modal = el('div', { class: 'dh-modal' }, [
			el('h3', { text: 'Remove habit?' }),
			el('p', { text: '“' + habit.name + '” and all its tracked days will be deleted.' }),
			el('div', { class: 'dh-modal-actions' }, [
				el('button', { class: 'dh-btn', text: 'Cancel', onclick: close }),
				el('button', { class: 'dh-btn primary', text: 'Remove', onclick: function () { send({ type: 'removeHabit', id: habit.id }); close(); } }),
			]),
		]);
		backdrop.appendChild(modal);
		backdrop.addEventListener('click', function (e) { if (e.target === backdrop) close(); });
		document.body.appendChild(backdrop);
	}

	// ---------------------------------------------------------------- render
	function render() {
		var root = document.getElementById('root');
		root.innerHTML = '';

		var tabs = el('div', { class: 'dh-tabs' });
		[['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly'], ['overview', 'Overview']].forEach(function (t) {
			tabs.appendChild(el('button', {
				class: 'dh-tab' + (view === t[0] ? ' active' : ''), text: t[1],
				onclick: function () { view = t[0]; render(); },
			}));
		});

		root.appendChild(el('div', { class: 'dh-header' }, [
			el('div', { class: 'dh-title', text: 'Daily Habits' }),
			tabs,
			el('button', { class: 'dh-btn primary', text: '＋ Habit', onclick: function () { openHabitModal(null); } }),
		]));

		if (!state.habits.length) {
			root.appendChild(el('div', { class: 'dh-empty', text: 'No habits yet. Tap “＋ Habit” to create your first one.' }));
			return;
		}

		var body = el('div');
		if (view === 'week') renderWeek(body);
		else if (view === 'month') renderMonth(body);
		else if (view === 'year') renderYear(body);
		else renderOverview(body);
		root.appendChild(body);
	}

	// ---------------------------------------------------------------- init
	function init() {
		send({ type: 'getData' }).catch(function (e) {
			document.getElementById('root').textContent = 'Daily Habits failed to load: ' + e;
		});
	}

	if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
	else init();
})();
