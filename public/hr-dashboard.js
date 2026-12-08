(function () {
  'use strict';

  const ADMIN_PAGES = [
    ['overview', 'Overview'], ['employees', 'Employees'], ['activity', 'Activity log'], ['attendance', 'Attendance'],
    ['leaves', 'Leave'], ['performance', 'Performance'], ['announcements', 'Notices'],
    ['events', 'Events'], ['documents', 'Documents'],
  ];
  const EMPLOYEE_PAGES = [
    ['overview', 'Overview'], ['profile', 'My Profile'], ['my-attendance', 'My Attendance'],
    ['leaves', 'Leave'], ['my-performance', 'My Performance'], ['announcements', 'Notices'],
    ['events', 'Events'], ['documents', 'My documents'],
  ];
  const TITLES = {
    overview: 'Overview', employees: 'Employees', attendance: 'Attendance', leaves: 'Leave',
    performance: 'Performance', announcements: 'Notices', events: 'Events', documents: 'Documents',
    profile: 'My Profile', 'my-attendance': 'My Attendance', 'my-performance': 'My Performance', activity: 'Activity log',
  };
  let root, activeUser, csrf, sendJson, sendMultipart, data = {}, currentPage = 'overview', loadError = '';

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
  function table(parent, title, rows, columns, empty, searchPlaceholder) {
    const section = panel(title);
    const scroller = el('div', null, 'hr-table-scroll'); const tableEl = el('table');
    const thead = el('thead'), tr = el('tr'); columns.forEach(c => { const th = el('th', c.label); th.scope = 'col'; tr.append(th); });
    thead.append(tr); tableEl.append(thead); const tbody = el('tbody');
    const renderRows = query => {
      tbody.replaceChildren();
      const filtered = rows.filter(item => !query || columns.map(c => c.value(item)).join(' ').toLowerCase().includes(query));
      if (!filtered.length) { const row = el('tr'), cell = el('td', rows.length ? 'No matching records.' : (empty || 'Nothing to show yet.')); cell.colSpan = columns.length; row.append(cell); tbody.append(row); return; }
      filtered.forEach(item => {
        const row = el('tr'); columns.forEach(c => {
          const cell = el('td'); const value = c.value(item);
          if (c.link && value && /^https:\/\//i.test(String(value))) { const a = el('a', c.text ? c.text(item) : value); a.href = String(value); a.rel = 'noopener noreferrer'; a.target = '_blank'; cell.append(a); }
          else cell.textContent = value === undefined || value === null || value === '' ? '—' : String(value);
          row.append(cell);
        }); tbody.append(row);
      });
    };
    if (searchPlaceholder) {
      const tools = el('div', null, 'hr-filter-row'); const input = el('input'); input.type = 'search'; input.placeholder = searchPlaceholder; input.setAttribute('aria-label', searchPlaceholder);
      input.addEventListener('input', () => renderRows(input.value.trim().toLowerCase())); tools.append(input); section.append(tools);
    }
    renderRows(''); tableEl.append(tbody); scroller.append(tableEl); section.append(scroller); parent.append(section);
  }
  function documentEditor(parent) {
    const box = el('section', null, 'hr-panel hr-form-panel'); box.append(el('h3', 'Upload or edit a document'));
    const form = el('form'); form.noValidate = false;
    const id = el('input'); id.type = 'hidden'; id.name = 'id'; form.append(id);
    const title = field(form, 'Title', 'title', 'text', true);
    const category = field(form, 'Category', 'category', 'text', true);
    const url = field(form, 'HTTPS document URL (optional)', 'url', 'url', false);
    const file = field(form, 'Upload file (JPG, JPEG, or PDF; max 10 MB)', 'document_file', 'file', false); file.accept = '.jpg,.jpeg,.pdf,application/pdf,image/jpeg';
    const scope = field(form, 'Who should see this?', 'scope', 'select', true, [['', 'Choose a sharing option'], ['all', 'Everyone'], ['employee', 'All employees'], ['admin', 'Administrators'], ['individual', 'One specific employee']]);
    const target = field(form, 'Select employee', 'target_user_id', 'select', false, [['', 'Choose an active employee'], ...arr(data.employees).filter(employee => employee.status === 'active').map(employee => [String(employee.id), `${displayName(employee)} · ${employee.email}`])]);
    const status = field(form, 'Status', 'status', 'select', true, [['draft', 'Draft'], ['published', 'Published']]);
    const description = field(form, 'Description', 'description', 'textarea', false);
    const recipientField = target.closest('.hr-field');
    const syncRecipientField = () => { const individual = scope.value === 'individual'; recipientField.hidden = !individual; target.required = individual; if (!individual) target.value = ''; };
    scope.addEventListener('change', syncRecipientField); syncRecipientField();
    const feedback = el('p', '', 'hr-feedback'); feedback.setAttribute('aria-live', 'polite');
    const submit = el('button', 'Save document', 'hr-button'); submit.type = 'submit'; form.append(submit, feedback);
    form.addEventListener('submit', async event => {
      event.preventDefault(); feedback.textContent = ''; submit.disabled = true;
      if (typeof sendMultipart !== 'function') { feedback.textContent = 'File upload is unavailable. Refresh the portal and try again.'; submit.disabled = false; return; }
      const body = new FormData(form); body.set('action', 'document_save');
      try { await sendMultipart('api/hr.php', body); feedback.textContent = 'Document saved.'; form.reset(); id.value = ''; syncRecipientField(); await HRDashboard.refresh(); }
      catch (error) { feedback.textContent = error.message || 'The document could not be saved.'; }
      finally { submit.disabled = false; }
    });
    box.append(form); parent.append(box);
    return {
      load(item) {
        id.value = item.id || ''; title.value = item.title || ''; category.value = item.category || ''; url.value = /^https:\/\//i.test(String(item.url || '')) ? item.url : '';
        description.value = item.description || ''; scope.value = item.target_user_id ? 'individual' : (item.audience || 'all'); target.value = item.target_user_id ? String(item.target_user_id) : ''; status.value = item.status || 'draft'; file.value = ''; syncRecipientField(); form.scrollIntoView({ behavior: 'smooth', block: 'center' }); title.focus({ preventScroll: true });
      },
    };
  }

  function documentLibrary(parent, editor) {
    const admin = roleAdmin(); const rows = arr(data.documents);
    const section = panel(admin ? 'Company documents' : 'My document library', admin ? 'Search titles or descriptions, filter by category, and see which employee-specific links are assigned privately.' : 'Search titles or descriptions and narrow the library by category.');
    const controls = el('div', null, 'hr-filter-row'); const query = el('input'); query.type = 'search'; query.placeholder = 'Search documents'; query.setAttribute('aria-label', 'Search documents');
    const category = el('select'); category.setAttribute('aria-label', 'Filter by document category');
    [['', 'All categories'], ...Array.from(new Set(rows.map(x => String(x.category || 'Other')))).sort().map(x => [x, x])].forEach(([value, label]) => { const option = el('option', label); option.value = value; category.append(option); });
    controls.append(query, category); section.append(controls);
    const list = el('div', null, 'hr-document-list');
    const renderList = () => {
      list.replaceChildren(); const term = query.value.trim().toLowerCase();
      const filtered = rows.filter(item => (!term || [item.title, item.description, item.category, item.target_name].join(' ').toLowerCase().includes(term)) && (!category.value || String(item.category || 'Other') === category.value));
      if (!filtered.length) { list.append(el('p', rows.length ? 'No matching documents.' : 'No published documents yet.', 'hr-empty')); return; }
      filtered.forEach(item => {
        const card = el('article', null, 'hr-item'); card.append(el('h4', val(item, ['title'], 'Untitled')));
        const meta = el('p'); meta.append(el('strong', 'Category: '), el('span', val(item, ['category'], 'Other'))); card.append(meta);
        if (item.description) card.append(el('p', item.description));
        if (admin) {
          const adminMeta = el('p');
          const visibility = item.target_user_id ? `One employee — ${val(item, ['target_name'], 'Assigned employee')}` : `Shared with ${val(item, ['audience'])}`;
          adminMeta.append(el('strong', 'Visibility: '), el('span', visibility), el('strong', ' · Status: '), el('span', val(item, ['status'])));
          card.append(adminMeta);
        }
        if (item.url && (/^https:\/\//i.test(String(item.url)) || /^(?:\/|api\/)/i.test(String(item.url)))) { const link = el('a', 'Open document'); link.href = new URL(String(item.url), window.location.href).href; link.target = '_blank'; link.rel = 'noopener noreferrer'; card.append(link); }
        if (admin) {
          const actions = el('div', null, 'hr-actions');
          const edit = el('button', 'Edit document', 'hr-button'); edit.type = 'button'; edit.addEventListener('click', () => editor.load(item)); actions.append(edit);
          const remove = el('button', 'Delete document', 'hr-button'); remove.type = 'button'; remove.addEventListener('click', async () => {
            if (!window.confirm(`Delete “${val(item, ['title'], 'this document')}”? This removes the document record and any uploaded file permanently.`)) return;
            remove.disabled = true;
            try { await sendJson('api/hr.php', { action: 'document_delete', id: item.id }); await HRDashboard.refresh(); }
            catch (error) { remove.disabled = false; window.alert(error.message || 'The document could not be deleted.'); }
          }); actions.append(remove); card.append(actions);
        }
        list.append(card);
      });
    };
    query.addEventListener('input', renderList); category.addEventListener('change', renderList); renderList(); section.append(list); parent.append(section);
  }
  function activityLog(parent) {
    const rows = arr(data.activity); const section = panel('Recent activity', 'Sensitive HR actions are recorded with an actor and UTC timestamp. The feed shows at most 250 recent entries; export follows the current search. It contains action metadata, not leave reasons or review text.');
    const controls = el('div', null, 'hr-filter-row'); const input = el('input'); input.type = 'search'; input.placeholder = 'Search activity'; input.setAttribute('aria-label', 'Search activity');
    const exportButton = el('button', 'Export visible (latest 250)', 'hr-button'); exportButton.type = 'button';
    controls.append(input, exportButton); section.append(controls);
    const columns = [
      { label: 'When (UTC)', value: x => val(x, ['created_at']) }, { label: 'Actor', value: x => val(x, ['actor_name']) },
      { label: 'Action', value: x => val(x, ['action']) }, { label: 'Record', value: x => `${val(x, ['subject_type'])}${x.subject_id ? ' #' + x.subject_id : ''}` },
      { label: 'Employee', value: x => val(x, ['target_name'], '—') }, { label: 'Summary', value: x => val(x, ['summary']) },
    ];
    const scroller = el('div', null, 'hr-table-scroll'), tableEl = el('table'), thead = el('thead'), tr = el('tr'), tbody = el('tbody');
    columns.forEach(c => { const th = el('th', c.label); th.scope = 'col'; tr.append(th); }); thead.append(tr); tableEl.append(thead, tbody); scroller.append(tableEl); section.append(scroller);
    let visible = rows;
    const draw = () => {
      const term = input.value.trim().toLowerCase(); visible = rows.filter(row => !term || columns.map(c => c.value(row)).join(' ').toLowerCase().includes(term)); tbody.replaceChildren();
      if (!visible.length) { const row = el('tr'), cell = el('td', rows.length ? 'No matching activity.' : 'No activity has been recorded yet.'); cell.colSpan = columns.length; row.append(cell); tbody.append(row); return; }
      visible.forEach(item => { const row = el('tr'); columns.forEach(c => row.append(el('td', c.value(item)))); tbody.append(row); });
    };
    input.addEventListener('input', draw); draw();
    exportButton.addEventListener('click', () => {
      const quote = value => {
        const text = String(value ?? ''); const safe = /^[\u0000-\u0020]*[=+\-@]/.test(text) ? "'" + text : text;
        return '"' + safe.replaceAll('"', '""') + '"';
      };
      const csv = [columns.map(c => quote(c.label)).join(','), ...visible.map(item => columns.map(c => quote(c.value(item))).join(','))].join('\r\n');
      const url = URL.createObjectURL(new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })); const link = el('a'); link.href = url; link.download = 'aurakare-activity-log.csv'; document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    });
    parent.append(section);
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
      if (admin) {
        const pendingLeaves = arr(data.leaves).filter(item => String(item.status || '').toLowerCase() === 'pending');
        const pendingCount = Number(stats.pendingLeaves) || pendingLeaves.length;
        const approvals = panel(`Pending leave approvals (${pendingCount})`, 'Employee requests stay pending until an administrator records a decision.');
        approvals.classList.add('hr-approval-queue');
        if (pendingLeaves.length) {
          approvals.classList.add('has-pending');
          pendingLeaves.slice(0, 5).forEach(item => {
            const request = el('article', null, 'hr-item');
            request.append(el('h4', displayName(item)));
            request.append(el('p', `${val(item, ['leave_type', 'leaveType'], 'Leave')} · ${val(item, ['start_date', 'startDate'])} – ${val(item, ['end_date', 'endDate'])}`));
            approvals.append(request);
          });
          if (pendingCount > pendingLeaves.length) approvals.append(el('p', `${pendingCount - pendingLeaves.length} additional pending request(s) are not in the current page of results.`, 'hr-muted'));
          else if (pendingLeaves.length > 5) approvals.append(el('p', `${pendingLeaves.length - 5} more pending request(s) are in the Leave section.`, 'hr-muted'));
          const review = el('button', 'Review pending requests', 'hr-button');
          review.type = 'button';
          review.addEventListener('click', () => { currentPage = 'leaves'; render(); root.querySelector('.hr-main h1').focus(); });
          approvals.append(review);
        } else {
          approvals.append(el('p', pendingCount ? 'Pending requests are counted but could not be loaded. Refresh the dashboard to retry.' : 'No leave requests need your attention.', 'hr-empty'));
        }
        content.append(approvals);
      }
      if (!admin) {
        addClock(content); cards(content, 'Latest notices', arr(data.announcements).slice(0, 3), [['Published', ['publishAt', 'publish_at', 'createdAt']]]);
      } else {
        table(content, 'Latest activity', arr(data.activity).slice(0, 5), [
          { label: 'When (UTC)', value: x => val(x, ['created_at']) }, { label: 'Actor', value: x => val(x, ['actor_name']) },
          { label: 'Action', value: x => val(x, ['action']) }, { label: 'Summary', value: x => val(x, ['summary']) },
        ], 'No activity has been recorded yet.');
      }
      return;
    }
    if (currentPage === 'employees') {
      const employees = arr(data.employees);
      const addEmployee = el('button', 'Add employee', 'hr-button'); addEmployee.type = 'button';
      addEmployee.addEventListener('click', () => { const tools = document.querySelector('#admin-tools'); if (tools) { tools.open = true; tools.scrollIntoView({ behavior: 'smooth', block: 'center' }); document.querySelector('#invite-email')?.focus({ preventScroll: true }); } });
      content.append(addEmployee);
      const profileInputs = addForm(content, 'Update employee profile', [
        { label: 'Employee', name: 'userId', options: arr(data.employees).map(x => [String(val(x, ['id', 'userId', 'user_id'], '')), `${displayName(x)} · ${val(x, ['email'], '')}`]), required: true },
        { label: 'Email', name: 'email', type: 'email', required: true },
        { label: 'Employee code', name: 'employee_code', type: 'text' },
        { label: 'First name', name: 'firstName', type: 'text' }, { label: 'Last name', name: 'lastName', type: 'text' },
        { label: 'Department', name: 'department', type: 'text' }, { label: 'Job title', name: 'jobTitle', type: 'text' },
        { label: 'Phone', name: 'phone', type: 'tel' }, { label: 'Hire date', name: 'hireDate', type: 'date' },
      ], 'profile_save', 'Save profile', 'Employee profile saved.');
      const profileForm = profileInputs.userId.form;
      table(content, 'Employee directory', employees, [
        { label: 'ID', value: x => val(x, ['id', 'userId', 'user_id']) }, { label: 'Name', value: displayName }, { label: 'Department', value: x => val(x, ['department']) },
        { label: 'Job title', value: x => val(x, ['jobTitle', 'job_title']) }, { label: 'Email', value: x => val(x, ['email']) }, { label: 'Access', value: x => val(x, ['status']) },
      ], 'No employees found.', 'Search name, ID, department');
      const controls = panel('Employee actions', 'Edit employee details or disable portal access. Disabled accounts retain their HR records and can be restored or permanently removed.');
      if (!employees.length) controls.append(el('p', 'No employee accounts found.', 'hr-empty'));
      employees.forEach(employee => {
        const item = el('article', null, 'hr-item');
        item.append(el('h4', `${displayName(employee)} · ${val(employee, ['email'])}`));
        const meta = el('p', `${val(employee, ['department'])} · Access: ${val(employee, ['status'])}`); item.append(meta);
        const actions = el('div', null, 'hr-actions');
        const edit = el('button', 'Edit details', 'hr-button'); edit.type = 'button';
        edit.addEventListener('click', () => {
          profileInputs.userId.value = String(employee.id);
          profileInputs.email.value = employee.email || '';
          profileInputs.employee_code.value = employee.employee_code || '';
          profileInputs.firstName.value = employee.first_name || '';
          profileInputs.lastName.value = employee.last_name || '';
          profileInputs.department.value = employee.department || '';
          profileInputs.jobTitle.value = employee.job_title || '';
          profileInputs.phone.value = employee.phone || '';
          profileInputs.hireDate.value = employee.hire_date || '';
          profileForm.scrollIntoView({ behavior: 'smooth', block: 'center' });
          profileInputs.employee_code.focus({ preventScroll: true });
        });
        actions.append(edit);
        if (employee.status === 'active' || employee.status === 'pending') {
          const disable = el('button', 'Disable access', 'hr-button'); disable.type = 'button';
          disable.addEventListener('click', async () => {
            const pendingNote = employee.status === 'pending' ? ' Any outstanding activation link will also stop working.' : '';
            if (!window.confirm(`Disable portal access for ${displayName(employee)} (${employee.email})? Their account and HR records will be retained, and access can be restored later.${pendingNote}`)) return;
            disable.disabled = true;
            try { await sendJson('api/hr.php', { action: 'employee_disable', userId: employee.id }); await HRDashboard.refresh(); }
            catch (error) { disable.disabled = false; window.alert(error.message || 'Employee access could not be disabled.'); }
          }); actions.append(disable);
        }
        item.append(actions); controls.append(item);
      });
      content.append(controls);
      const removedEmployees = arr(data.removedEmployees);
      const removedSection = el('details', null, 'hr-panel hr-removed-employees');
      removedSection.append(el('summary', `Disabled employees (${removedEmployees.length})`));
      removedSection.append(el('p', 'These accounts cannot sign in. Their HR records remain preserved until you permanently remove the account.', 'hr-muted'));
      if (!removedEmployees.length) removedSection.append(el('p', 'No employees have disabled access.', 'hr-empty'));
      removedEmployees.forEach(employee => {
        const item = el('article', null, 'hr-item');
        item.append(el('h4', `${displayName(employee)} · ${val(employee, ['email'])}`));
        const actions = el('div', null, 'hr-actions');
        const restore = el('button', 'Restore access', 'hr-button'); restore.type = 'button';
        restore.addEventListener('click', async () => {
          if (!window.confirm(`Restore portal access for ${displayName(employee)} (${employee.email})? Previously active accounts return as active. Accounts that had not completed activation return as pending and need a new activation link.`)) return;
          restore.disabled = true;
          try { await sendJson('api/hr.php', { action: 'employee_restore', userId: employee.id }); await HRDashboard.refresh(); }
          catch (error) { restore.disabled = false; window.alert(error.message || 'Employee could not be restored.'); }
        });
        actions.append(restore);
        const remove = el('button', 'Permanently remove', 'hr-button'); remove.type = 'button';
        remove.addEventListener('click', async () => {
          if (!window.confirm(`Permanently remove ${displayName(employee)} (${employee.email})? This permanently deletes the employee account, profile, attendance, leave, performance, and targeted document records. This cannot be undone.`)) return;
          remove.disabled = true;
          try { await sendJson('api/hr.php', { action: 'employee_remove', userId: employee.id }); await HRDashboard.refresh(); }
          catch (error) { remove.disabled = false; window.alert(error.message || 'Employee account could not be permanently removed.'); }
        });
        actions.append(remove); item.append(actions); removedSection.append(item);
      });
      content.append(removedSection); return;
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
        { label: 'Decision', name: 'status', options: [['', 'Select a decision'], ['approved', 'Approve'], ['rejected', 'Reject']], required: true },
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
          { label: 'Employee', name: 'userId', options: arr(data.employees).filter(x => x.status === 'active').map(x => [String(val(x, ['id', 'userId', 'user_id'], '')), `${displayName(x)} · ${val(x, ['email'], '')}`]), required: true }, { label: 'Month', name: 'month', type: 'month', required: true },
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
    if (currentPage === 'activity' && admin) { activityLog(content); return; }
    if (currentPage === 'documents') {
      if (admin) {
        const editor = documentEditor(content);
        documentLibrary(content, editor); return;
      }
      documentLibrary(content); return;
    }
  }
  function render() {
    if (!root) return;
    root.replaceChildren(); root.classList.add('hr-dashboard');
    const shell = el('div', null, 'hr-shell'); const sidebar = el('aside', null, 'hr-sidebar');
    sidebar.setAttribute('aria-label', 'Dashboard navigation');
    const brand = el('div', null, 'hr-brand');
    const logo = document.createElement('img');
    logo.src = 'aurakare-logo-v2.png'; logo.alt = 'AuraKare Solutions';
    brand.append(logo); sidebar.append(brand);
    const who = el('div', null, 'hr-user'); who.append(el('span', String(activeUser?.role || 'employee').toUpperCase(), 'hr-user-role'), el('strong', displayName(activeUser))); sidebar.append(who);
    const nav = el('nav'); nav.setAttribute('aria-label', 'HR dashboard'); const pages = roleAdmin() ? ADMIN_PAGES : EMPLOYEE_PAGES;
    pages.forEach(([key, label]) => {
      const button = el('button', null, 'hr-nav-link' + (currentPage === key ? ' is-active' : ''));
      button.type = 'button'; button.append(el('span', label));
      if (roleAdmin() && key === 'leaves') {
        const pendingCount = Number((data.stats || {}).pendingLeaves) || 0;
        if (pendingCount > 0) {
          const badge = el('span', pendingCount > 99 ? '99+' : String(pendingCount), 'hr-nav-count');
          badge.setAttribute('aria-hidden', 'true'); button.append(badge);
          button.setAttribute('aria-label', `${label}, ${pendingCount} pending approval${pendingCount === 1 ? '' : 's'}`);
        }
      }
      if (currentPage === key) button.setAttribute('aria-current', 'page');
      button.addEventListener('click', () => { currentPage = key; render(); root.querySelector('.hr-main h1').focus(); }); nav.append(button);
    });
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
    mount(container, user, csrfToken, postJson, postMultipart) {
      if (!container || typeof container.replaceChildren !== 'function') throw new TypeError('A valid dashboard container is required.');
      if (typeof postJson !== 'function') throw new TypeError('A postJson function is required.');
      root = container; activeUser = user || {}; csrf = csrfToken || ''; sendJson = postJson; sendMultipart = postMultipart; data = {}; loadError = ''; currentPage = 'overview'; render(); refresh();
    },
    refresh,
  };
})();
