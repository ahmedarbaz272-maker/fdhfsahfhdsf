(function () {
  'use strict';

  const ADMIN_PAGES = [
    ['overview', 'Overview'], ['employees', 'Employees'], ['attendance', 'Attendance'],
    ['leaves', 'Leave'], ['performance', 'Performance'], ['announcements', 'Notices'],
    ['events', 'Events'], ['documents', 'Documents'],
  ];
  const EMPLOYEE_PAGES = [
    ['overview', 'Overview'], ['profile', 'My Profile'], ['my-attendance', 'My Attendance'],
    ['leaves', 'Leave'], ['my-performance', 'My Performance'], ['announcements', 'Notices'],
    ['events', 'Events'], ['documents', 'Documents'],
  ];
  const TITLES = {
    overview: 'Overview', employees: 'Employees', attendance: 'Attendance', leaves: 'Leave',
    performance: 'Performance', announcements: 'Notices', events: 'Events', documents: 'Documents',
    profile: 'My Profile', 'my-attendance': 'My Attendance', 'my-performance': 'My Performance',
  };
  let root, activeUser, csrf, sendJson, data = {}, currentPage = 'overview', loadError = '';

  function el(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined && text !== null) node.textContent = String(text);
    if (className) node.className = className;
    return node;
  }
  function val(obj, keys, fallback) {
    for (const key of keys) if (obj && obj[key] !== undefined && obj[key] !== null && obj[key] !== '') return obj[key];
    return fallback === undefined ? '—' : fallback;
  }
  function arr(value) { return Array.isArray(value) ? value : []; }
  function roleAdmin() { return activeUser && activeUser.role === 'admin'; }
  function displayName(person) {
    const full = [val(person, ['firstName', 'first_name'], ''), val(person, ['lastName', 'last_name'], '')].filter(Boolean).join(' ').trim();
    return full || val(person, ['name', 'email'], 'Employee');
  }
  function field(form, labelText, name, type, required, options) {
    const wrap = el('div', null, 'hr-field');
    const id = 'hr-' + name + '-' + Math.random().toString(36).slice(2, 8);
    const label = el('label', labelText); label.htmlFor = id; wrap.append(label);
    let input;
    if (options) {
      input = el('select');
      options.forEach(([value, caption]) => { const option = el('option', caption); option.value = value; input.append(option); });
    } else if (type === 'textarea') input = el('textarea');
    else { input = el('input'); input.type = type || 'text'; }
    input.id = id; input.name = name; if (required) input.required = true;
    if (type === 'date' || type === 'month') input.setAttribute('autocomplete', 'off');
    wrap.append(input); form.append(wrap); return input;
  }
  function addForm(parent, title, fields, action, buttonText, successText) {
    const box = el('section', null, 'hr-panel hr-form-panel');
    box.append(el('h3', title));
    const form = el('form'); form.noValidate = false;
    const inputs = {};
    fields.forEach(f => { inputs[f.name] = field(form, f.label, f.name, f.type, f.required, f.options); });
    const feedback = el('p', '', 'hr-feedback'); feedback.setAttribute('aria-live', 'polite');
    const submit = el('button', buttonText, 'hr-button'); submit.type = 'submit'; form.append(submit, feedback);
    form.addEventListener('submit', async event => {
      event.preventDefault(); feedback.textContent = ''; submit.disabled = true;
      const body = { action };
      Object.keys(inputs).forEach(key => { body[key] = inputs[key].value.trim(); });
      try {
        await sendJson('api/hr.php', body);
        feedback.textContent = successText || 'Saved.'; form.reset(); await HRDashboard.refresh();
      } catch (error) { feedback.textContent = error.message || 'The request could not be completed.'; }
      finally { submit.disabled = false; }
    });
    box.append(form); parent.append(box); return inputs;
  }
  function panel(title, description) {
    const section = el('section', null, 'hr-panel'); section.append(el('h3', title));
    if (description) section.append(el('p', description, 'hr-muted'));
    return section;
  }
  function table(parent, title, rows, columns, empty) {
    const section = panel(title);
    if (!rows.length) { section.append(el('p', empty || 'Nothing to show yet.', 'hr-empty')); parent.append(section); return; }
    const scroller = el('div', null, 'hr-table-scroll'); const tableEl = el('table');
    const thead = el('thead'), tr = el('tr'); columns.forEach(c => { const th = el('th', c.label); th.scope = 'col'; tr.append(th); });
    thead.append(tr); tableEl.append(thead); const tbody = el('tbody');
    rows.forEach(item => {
      const row = el('tr'); columns.forEach(c => {
        const cell = el('td'); const value = c.value(item);
        if (c.link && value && /^https:\/\//i.test(String(value))) { const a = el('a', c.text ? c.text(item) : value); a.href = String(value); a.rel = 'noopener noreferrer'; a.target = '_blank'; cell.append(a); }
        else cell.textContent = value === undefined || value === null || value === '' ? '—' : String(value);
        row.append(cell);
      }); tbody.append(row);
    });
    tableEl.append(tbody); scroller.append(tableEl); section.append(scroller); parent.append(section);
  }
  function cards(parent, title, rows, fields, empty) {
    const section = panel(title);
    if (!rows.length) section.append(el('p', empty || 'Nothing has been published yet.', 'hr-empty'));
    rows.forEach(item => {
      const card = el('article', null, 'hr-item'); card.append(el('h4', val(item, ['title'], 'Untitled')));
      fields.forEach(([label, keys]) => { const line = el('p'); line.append(el('strong', label + ': '), el('span', val(item, keys))); card.append(line); });
      if (item.url && /^https:\/\//i.test(String(item.url))) { const link = el('a', 'Open document'); link.href = String(item.url); link.target = '_blank'; link.rel = 'noopener noreferrer'; card.append(link); }
      section.append(card);
    }); parent.append(section);
  }
  function addClock(parent) {
    const section = panel('Today', 'Record your own attendance.');
    const today = data.todayAttendance || {};
    const checkIn = val(today, ['checkIn', 'check_in', 'check_in_at', 'clockIn'], 'Not recorded');
    const checkOut = val(today, ['checkOut', 'check_out', 'check_out_at', 'clockOut'], 'Not recorded');
    const hasCheckedIn = checkIn !== 'Not recorded'; const hasCheckedOut = checkOut !== 'Not recorded';
    const status = el('p', `Check-in (UTC): ${checkIn} · Check-out (UTC): ${checkOut}`, 'hr-muted'); section.append(status);
    const actions = el('div', null, 'hr-actions');
    [['clock_in', 'Check in'], ['clock_out', 'Check out']].forEach(([action, text]) => {
      const button = el('button', text, 'hr-button'); button.type = 'button';
      button.disabled = action === 'clock_in' ? hasCheckedIn : (!hasCheckedIn || hasCheckedOut);
      button.addEventListener('click', async () => {
        button.disabled = true; status.textContent = 'Saving attendance…';
        try { await sendJson('api/hr.php', { action }); await HRDashboard.refresh(); }
        catch (error) { status.textContent = error.message || 'Attendance could not be recorded.'; }
        finally { button.disabled = false; }
      }); actions.append(button);
    }); section.append(actions); parent.append(section);
  }
  function buildPage(content) {
    if (loadError) { const error = panel('Could not load dashboard', loadError); const retry = el('button', 'Try again', 'hr-button'); retry.type = 'button'; retry.onclick = () => HRDashboard.refresh(); error.append(retry); content.append(error); return; }
    const admin = roleAdmin();
    if (currentPage === 'overview') {
      const summary = panel(admin ? 'Company snapshot' : 'Your workspace', admin ? 'Company-wide HR overview.' : 'Your personal HR information and published updates.');
      const stats = data.stats && typeof data.stats === 'object' ? data.stats : {};
      const statsBox = el('div', null, 'hr-stats');
      Object.keys(stats).slice(0, 6).forEach(key => { const item = el('div', null, 'hr-stat'); item.append(el('span', key.replace(/([A-Z])/g, ' $1').replace(/_/g, ' ')), el('strong', stats[key] == null ? '—' : stats[key])); statsBox.append(item); });
      if (!statsBox.childNodes.length) statsBox.append(el('p', 'Your dashboard is ready.', 'hr-empty'));
      summary.append(statsBox); content.append(summary);
      if (!admin) { addClock(content); cards(content, 'Latest notices', arr(data.announcements).slice(0, 3), [['Published', ['publishAt', 'publish_at', 'createdAt']]]); }
      return;
    }
    if (currentPage === 'employees') {
      addForm(content, 'Update employee profile', [
        { label: 'Employee', name: 'userId', options: arr(data.employees).map(x => [String(val(x, ['id', 'userId', 'user_id'], '')), `${displayName(x)} · ${val(x, ['email'], '')}`]), required: true },
        { label: 'Employee code', name: 'employee_code', type: 'text' },
        { label: 'First name', name: 'firstName', type: 'text' }, { label: 'Last name', name: 'lastName', type: 'text' },
        { label: 'Department', name: 'department', type: 'text' }, { label: 'Job title', name: 'jobTitle', type: 'text' },
        { label: 'Phone', name: 'phone', type: 'tel' }, { label: 'Hire date', name: 'hireDate', type: 'date' },
      ], 'profile_save', 'Save profile', 'Employee profile saved.');
      table(content, 'Employee directory', arr(data.employees), [
        { label: 'ID', value: x => val(x, ['id', 'userId', 'user_id']) }, { label: 'Name', value: displayName }, { label: 'Department', value: x => val(x, ['department']) },
        { label: 'Job title', value: x => val(x, ['jobTitle', 'job_title']) }, { label: 'Email', value: x => val(x, ['email']) },
      ], 'No employees found.'); return;
    }
    if (currentPage === 'attendance' || currentPage === 'my-attendance') {
      if (!admin) addClock(content);
      table(content, admin ? 'Attendance records' : 'My attendance', arr(data.attendance), [
        ...(admin ? [{ label: 'Employee', value: x => displayName(x.profile || x.employee || x) }] : []),
        { label: 'Date', value: x => val(x, ['date', 'workDate', 'work_date']) },
        { label: 'Check-in (UTC)', value: x => val(x, ['checkIn', 'check_in', 'check_in_at', 'clockIn']) },
        { label: 'Check-out (UTC)', value: x => val(x, ['checkOut', 'check_out', 'check_out_at', 'clockOut']) },
        { label: 'Status', value: x => val(x, ['status']) },
      ], 'No attendance records found.'); return;
    }
    if (currentPage === 'leaves') {
      if (!admin) addForm(content, 'Request leave', [
        { label: 'Leave type', name: 'leaveType', options: [['annual', 'Annual'], ['sick', 'Sick'], ['personal', 'Personal'], ['unpaid', 'Unpaid'], ['other', 'Other']], required: true },
        { label: 'Start date', name: 'startDate', type: 'date', required: true }, { label: 'End date', name: 'endDate', type: 'date', required: true },
        { label: 'Reason (do not include medical details)', name: 'reason', type: 'textarea', required: true },
      ], 'leave_create', 'Submit request', 'Leave request submitted.');
      table(content, admin ? 'Leave requests' : 'My leave requests', arr(data.leaves), [
        ...(admin ? [{ label: 'Employee', value: x => displayName(x.profile || x.employee || x) }] : []),
        { label: 'Type', value: x => val(x, ['leaveType', 'leave_type', 'type']) },
        { label: 'Dates', value: x => `${val(x, ['startDate', 'start_date'])} – ${val(x, ['endDate', 'end_date'])}` },
        { label: 'Reason', value: x => val(x, ['reason']) }, { label: 'Status', value: x => val(x, ['status']) },
      ], 'No leave requests found.');
      if (admin) arr(data.leaves).filter(x => String(x.status || '').toLowerCase() === 'pending').forEach(item => {
        const reviewInputs = addForm(content, `Review leave · ${displayName(item.employee || item.profile || item)}`, [
        { label: 'Decision', name: 'status', options: [['approved', 'Approve'], ['rejected', 'Reject']], required: true },
        { label: 'Review note', name: 'reviewNote', type: 'textarea' },
        ], 'leave_decide', 'Save decision', 'Leave decision saved.');
        const hidden = document.createElement('input'); hidden.type = 'hidden'; hidden.name = 'requestId';
        hidden.value = val(item, ['id', 'requestId', 'request_id'], '');
        reviewInputs.requestId = hidden; content.lastElementChild.querySelector('form').append(hidden);
      });
      return;
    }
    if (currentPage === 'performance' || currentPage === 'my-performance') {
      if (admin) {
        const form = addForm(content, 'Create or update monthly report', [
          { label: 'Employee', name: 'userId', options: arr(data.employees).map(x => [String(val(x, ['id', 'userId', 'user_id'], '')), `${displayName(x)} · ${val(x, ['email'], '')}`]), required: true }, { label: 'Month', name: 'month', type: 'month', required: true },
          { label: 'Rating (1–5)', name: 'rating', type: 'number', required: true }, { label: 'Summary', name: 'summary', type: 'textarea', required: true },
          { label: 'Goals', name: 'goals', type: 'textarea', required: true }, { label: 'Manager comments', name: 'managerComments', type: 'textarea', required: true },
        ], 'performance_save', 'Save report', 'Monthly report saved.'); form.rating.min = '1'; form.rating.max = '5';
      }
      table(content, admin ? 'Monthly performance reports' : 'My monthly reports', arr(data.performance), [
        ...(admin ? [{ label: 'Employee', value: x => displayName(x.profile || x.employee || x) }] : []),
        { label: 'Month', value: x => val(x, ['month', 'reportMonth', 'report_month']) }, { label: 'Rating', value: x => val(x, ['rating']) },
        { label: 'Summary', value: x => val(x, ['summary']) }, { label: 'Goals', value: x => val(x, ['goals']) },
        { label: 'Manager comments', value: x => val(x, ['managerComments', 'manager_comments']) },
        { label: 'Acknowledged', value: x => val(x, ['acknowledgedAt', 'acknowledged_at'], 'No') },
      ], 'No monthly reports found.');
      if (!admin) {
        content.append(el('p', 'Acknowledging confirms you received the report; it does not mean you agree with it.', 'hr-muted'));
        arr(data.performance).filter(x => !x.acknowledgedAt && !x.acknowledged_at).forEach(report => {
        const button = el('button', 'Acknowledge receipt', 'hr-button'); button.type = 'button'; button.addEventListener('click', async () => {
          button.disabled = true; try { await sendJson('api/hr.php', { action: 'performance_ack', reportId: val(report, ['id', 'reportId', 'report_id']) }); await HRDashboard.refresh(); }
          catch (error) { button.disabled = false; button.insertAdjacentText('afterend', error.message || ' Could not acknowledge.'); }
        }); content.append(button);
      }); }
      return;
    }
    if (currentPage === 'profile') {
      const profile = data.profile || {};
      if (!data.profile) { const emptyProfile = panel('Your profile'); emptyProfile.append(el('p', 'Your profile details have not been added yet. Contact an administrator to update them.', 'hr-empty')); content.append(emptyProfile); return; }
      table(content, 'Your profile', [{ ...profile, email: val(activeUser, ['email'], '') }], [
        { label: 'Email', value: x => val(x, ['email']) }, { label: 'First name', value: x => val(x, ['firstName', 'first_name']) },
        { label: 'Last name', value: x => val(x, ['lastName', 'last_name']) }, { label: 'Department', value: x => val(x, ['department']) },
        { label: 'Job title', value: x => val(x, ['jobTitle', 'job_title']) }, { label: 'Phone', value: x => val(x, ['phone']) },
        { label: 'Hire date', value: x => val(x, ['hireDate', 'hire_date']) },
      ], 'Your profile has not been added yet.');
      return;
    }
    if (currentPage === 'announcements') {
      if (admin) addForm(content, 'Publish a notice', [
        { label: 'Existing notice ID (leave blank to create)', name: 'id', type: 'number' },
        { label: 'Title', name: 'title', type: 'text', required: true }, { label: 'Notice', name: 'body', type: 'textarea', required: true },
        { label: 'Audience', name: 'audience', options: [['all', 'Everyone'], ['employee', 'Employees'], ['admin', 'Administrators']], required: true },
        { label: 'Status', name: 'status', options: [['draft', 'Draft'], ['published', 'Published']], required: true },
        { label: 'Publish at (UTC)', name: 'publishAt', type: 'datetime-local' }, { label: 'Expires at (UTC)', name: 'expiresAt', type: 'datetime-local' },
      ], 'announcement_save', 'Save notice', 'Notice saved.');
      const noticeFields = [['Notice', ['body']], ['Status', ['status']], ['Published', ['published_at', 'publishAt', 'publish_at']], ['Expires', ['expires_at', 'expiresAt']]];
      if (admin) noticeFields.unshift(['Record ID', ['id']]);
      cards(content, admin ? 'Company notices' : 'Published notices', arr(data.announcements), noticeFields, 'No published notices.'); return;
    }
    if (currentPage === 'events') {
      if (admin) addForm(content, 'Add an event', [
        { label: 'Existing event ID (leave blank to create)', name: 'id', type: 'number' },
        { label: 'Title', name: 'title', type: 'text', required: true }, { label: 'Description', name: 'description', type: 'textarea' },
        { label: 'Date and time (UTC)', name: 'eventAt', type: 'datetime-local', required: true }, { label: 'Location', name: 'location', type: 'text' },
        { label: 'Audience', name: 'audience', options: [['all', 'Everyone'], ['employee', 'Employees'], ['admin', 'Administrators']], required: true }, { label: 'Status', name: 'status', options: [['draft', 'Draft'], ['published', 'Published']], required: true },
      ], 'event_save', 'Save event', 'Event saved.');
      const eventFields = [['When (UTC)', ['starts_at', 'startsAt', 'eventAt', 'event_at']], ['Location', ['location']], ['Description', ['description']], ['Audience', ['audience']], ['Status', ['status']]];
      if (admin) eventFields.unshift(['Record ID', ['id']]);
      cards(content, admin ? 'Events' : 'Published events', arr(data.events), eventFields, 'No published events.'); return;
    }
    if (currentPage === 'documents') {
      if (admin) addForm(content, 'Share a document link', [
        { label: 'Existing document ID (leave blank to create)', name: 'id', type: 'number' },
        { label: 'Title', name: 'title', type: 'text', required: true }, { label: 'Category', name: 'category', type: 'text', required: true },
        { label: 'HTTPS document URL', name: 'url', type: 'url', required: true }, { label: 'Audience', name: 'audience', options: [['all', 'Everyone'], ['employee', 'Employees'], ['admin', 'Administrators']], required: true },
        { label: 'Status', name: 'status', options: [['draft', 'Draft'], ['published', 'Published']], required: true },
      ], 'document_save', 'Save link', 'Document link saved.');
      const documentFields = [['Category', ['category']], ['Audience', ['audience']], ['Status', ['status']]];
      if (admin) documentFields.unshift(['Record ID', ['id']]);
      cards(content, admin ? 'Shared documents' : 'Published documents', arr(data.documents), documentFields, 'No published documents.'); return;
    }
  }
  function render() {
    if (!root) return;
    root.replaceChildren(); root.classList.add('hr-dashboard');
    const shell = el('div', null, 'hr-shell'); const sidebar = el('aside', null, 'hr-sidebar');
    sidebar.setAttribute('aria-label', 'Dashboard navigation');
    const brand = el('div', null, 'hr-brand'); brand.append(el('span', 'AK', 'hr-brand-mark'), el('div', 'AuraKare', 'hr-brand-name')); sidebar.append(brand);
    const who = el('div', null, 'hr-user'); who.append(el('span', roleAdmin() ? 'ADMINISTRATOR' : 'EMPLOYEE', 'hr-user-role'), el('strong', displayName(activeUser))); sidebar.append(who);
    const nav = el('nav'); nav.setAttribute('aria-label', 'HR dashboard'); const pages = roleAdmin() ? ADMIN_PAGES : EMPLOYEE_PAGES;
    pages.forEach(([key, label]) => { const button = el('button', label, 'hr-nav-link' + (currentPage === key ? ' is-active' : '')); button.type = 'button'; if (currentPage === key) button.setAttribute('aria-current', 'page'); button.addEventListener('click', () => { currentPage = key; render(); root.querySelector('.hr-main h1').focus(); }); nav.append(button); });
    sidebar.append(nav); shell.append(sidebar);
    const main = el('section', null, 'hr-main'); const header = el('header', null, 'hr-header'); const heading = el('h1', TITLES[currentPage] || 'Overview'); heading.tabIndex = -1;
    const headingWrap = el('div', null, 'hr-heading-wrap'); headingWrap.append(heading); header.append(headingWrap);
    const refresh = el('button', 'Refresh', 'hr-refresh'); refresh.type = 'button'; refresh.addEventListener('click', () => HRDashboard.refresh()); header.append(refresh); main.append(header);
    const content = el('div', null, 'hr-content');
    if (!data || !Object.keys(data).length && !loadError) content.append(el('p', 'Loading your secure dashboard…', 'hr-loading'));
    else buildPage(content);
    main.append(content); shell.append(main); root.append(shell);
  }
  async function refresh() {
    if (!root) return;
    loadError = ''; render();
    try {
      const response = await fetch('api/hr.php', { credentials: 'same-origin', headers: csrf ? { 'X-CSRF-Token': csrf } : {} });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || 'Dashboard data could not be loaded.');
      data = result && typeof result === 'object' ? result : {};
      if (data.user) activeUser = data.user;
    } catch (error) { loadError = error.message || 'Dashboard data could not be loaded.'; }
    render();
  }
  window.HRDashboard = {
    mount(container, user, csrfToken, postJson) {
      if (!container || typeof container.replaceChildren !== 'function') throw new TypeError('A valid dashboard container is required.');
      if (typeof postJson !== 'function') throw new TypeError('A postJson function is required.');
      root = container; activeUser = user || {}; csrf = csrfToken || ''; sendJson = postJson; data = {}; loadError = ''; currentPage = 'overview'; render(); refresh();
    },
    refresh,
  };
})();
