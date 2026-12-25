const STORAGE_KEY = "nazzamly-data-v1";

const todayISO = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
};

const defaultData = () => ({
  settings: { wake: "07:00", sleep: "23:00", name: "مستخدم" },
  premium: {
    active: false,
    trialStartedAt: null,
    trialEndsAt: null,
    subscriptionEndsAt: null,
    paymentStatus: "none",
    paymentProvider: "",
    paymentPhone: "",
    paymentReference: ""
  },
  ai: { mode: "local", endpoint: "https://api.openai.com/v1", model: "gpt-4o-mini", history: [] },
  subjects: [
    { id: "s1", name: "الرياضيات", category: "امتحانات", color: "#6c63ff", hours: 8, exam: "" },
    { id: "s2", name: "الفيزياء", category: "فصول متراكمة", color: "#ff9f43", hours: 5, exam: "" }
  ],
  tasks: [
    { id: "t1", title: "مراجعة خطة اليوم", date: todayISO(), time: "07:30", subjectId: "", priority: "medium", duration: 20, done: false },
    { id: "t2", title: "حل تمارين التفاضل", date: todayISO(), time: "09:00", subjectId: "s1", priority: "high", duration: 60, done: false },
    { id: "t3", title: "مراجعة قوانين الحركة", date: todayISO(), time: "16:00", subjectId: "s2", priority: "medium", duration: 45, done: false }
  ],
  completedMinutes: 0,
  dailyLog: {}
});

let data = loadData();
if (!data.premium.trialStartedAt) {
  const trialStart = new Date();
  data.premium.trialStartedAt = trialStart.toISOString();
  data.premium.trialEndsAt = new Date(trialStart.getTime() + 5 * 24 * 60 * 60 * 1000).toISOString();
  saveData();
}
let activeView = "today";
let timer = null;
let remainingSeconds = 25 * 60;
let timerRunning = false;

function loadData() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    const defaults = defaultData();
    return {
      ...defaults,
      ...saved,
      settings: { ...defaults.settings, ...saved?.settings },
      premium: { ...defaults.premium, ...saved?.premium },
      ai: { ...defaults.ai, ...saved?.ai }
    };
  } catch {
    return defaultData();
  }
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;"
  })[char]);
}

function formatDate(iso, short = false) {
  if (!iso) return "";
  const date = new Date(`${iso}T12:00:00`);
  return new Intl.DateTimeFormat("ar-EG", short
    ? { weekday: "short", day: "numeric" }
    : { weekday: "long", day: "numeric", month: "long" }
  ).format(date);
}

function subjectName(id) {
  return data.subjects.find(subject => subject.id === id)?.name || "";
}

function currentDateISO() {
  return document.getElementById("taskDate")?.value || todayISO();
}

function render() {
  const root = document.getElementById("viewRoot");
  document.getElementById("todayDate").textContent = formatDate(todayISO());
  updatePremiumUI();
  document.querySelectorAll("[data-view]").forEach(button => {
    button.classList.toggle("active", button.dataset.view === activeView);
  });

  if (activeView === "today") renderToday(root);
  if (activeView === "tasks") renderTasks(root);
  if (activeView === "subjects") renderSubjects(root);
  if (activeView === "stats") renderStats(root);
  if (activeView === "ai") renderAI(root);
  if (activeView === "settings") renderSettings(root);
  syncSubjectOptions();
}

function renderToday(root) {
  document.getElementById("pageTitle").textContent = `صباح الخير، ${escapeHtml(data.settings.name)} 👋`;
  const todayTasks = data.tasks.filter(task => task.date === todayISO()).sort((a, b) => (a.time || "99").localeCompare(b.time || "99"));
  const done = todayTasks.filter(task => task.done).length;
  const percent = todayTasks.length ? Math.round(done / todayTasks.length * 100) : 0;

  root.innerHTML = `
    <div class="grid today-grid">
      <section>
        <div class="hero-card card">
          <div class="hero-content">
            <h2>خطتك لليوم جاهزة</h2>
            <p>${done} من ${todayTasks.length} مهام مكتملة</p>
            <div class="hero-progress">
              <div class="progress-track"><div class="progress-fill" style="width:${percent}%"></div></div>
              <span class="progress-copy">${percent}% مكتمل</span>
            </div>
          </div>
        </div>

        <div class="card" style="margin-top:18px">
          <div class="card-header"><h2>جدول اليوم</h2><button id="addTodayTask">+ مهمة جديدة</button></div>
          <div class="timeline">
            ${todayTasks.length ? todayTasks.map((task, index) => `
              <div class="timeline-row ${task.done ? "done" : ""} ${index === todayTasks.findIndex(item => !item.done) ? "now" : ""}">
                <div class="timeline-time">${escapeHtml(task.time || "--:--")}</div>
                <div class="timeline-dot"></div>
                <div>
                  <div class="timeline-title">${escapeHtml(task.title)}</div>
                  <div class="timeline-subject">${escapeHtml(subjectName(task.subjectId) || "مهمة عامة")} • ${task.duration} دقيقة</div>
                </div>
                <div class="priority ${task.priority}" title="الأولوية"></div>
              </div>
            `).join("") : `<div class="empty">لا توجد مهام اليوم. ابدأ بإضافة مهمتك الأولى.</div>`}
          </div>
        </div>
      </section>

      <aside class="grid">
        <div class="card focus-card">
          <div class="focus-ring" id="focusRing" style="--ring:${timerRunning ? (remainingSeconds / (25 * 60)) * 100 : 0}%">
            <div class="focus-time" id="focusTime">${formatTimer()}</div>
          </div>
          <div class="focus-info">
            <h3>جلسة تركيز</h3>
            <p>تقنية بومودورو لمدة 25 دقيقة</p>
            <div class="focus-actions">
              <button class="small-button" id="toggleTimer">${timerRunning ? "إيقاف مؤقت" : "ابدأ"}</button>
              <button class="small-button" id="resetTimer">إعادة</button>
            </div>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h3>مهام اليوم</h3><button id="openTasks">عرض الكل</button></div>
          <div class="task-list">
            ${todayTasks.length ? todayTasks.slice(0, 5).map(task => taskTemplate(task)).join("") : `<div class="empty">اليوم خفيف — أحسنت!</div>`}
          </div>
        </div>

        ${backlogCard()}
      </aside>
    </div>
    <button class="fab" id="fab" aria-label="إضافة مهمة">+</button>
  `;
  bindRowActions();
  document.getElementById("fab").onclick = openTaskDialog;
  document.getElementById("addTodayTask").onclick = openTaskDialog;
  document.getElementById("openTasks").onclick = () => setView("tasks");
  document.getElementById("toggleTimer").onclick = toggleTimer;
  document.getElementById("resetTimer").onclick = resetTimer;
  document.querySelectorAll("[data-open-backlog]").forEach(button => button.onclick = openBacklogDialog);
}

function backlogCard() {
  const subjects = data.subjects.filter(subject => subject.hours > 0);
  if (!subjects.length) {
    return `
      <div class="card">
        <div class="card-header"><h3>المتراكم الدراسي</h3><button data-open-backlog>اكتب المتراكم</button></div>
        <div class="empty">أضف مادة ثم اكتب كل ما متراكم عليك.</div>
      </div>
    `;
  }
  const top = subjects.sort((a, b) => b.hours - a.hours)[0];
  return `
    <div class="card">
      <div class="card-header"><h3>المتراكم الدراسي</h3><button data-open-backlog>اكتب المتراكم</button></div>
      <div class="subject-card" style="box-shadow:none">
        <div class="subject-top">
          <span class="subject-color" style="background:${escapeHtml(top.color)}"></span>
          <div><div class="subject-name">${escapeHtml(top.name)}</div><div class="subject-category">${escapeHtml(top.category || "مادة دراسية")}</div></div>
        </div>
        <div class="subject-hours"><span>متبقي للتغطية</span><strong>${top.hours} س</strong></div>
      </div>
    </div>
  `;
}

function taskTemplate(task) {
  return `
    <div class="task-row ${task.done ? "done" : ""}" data-task-id="${escapeHtml(task.id)}">
      <button class="task-check" data-action="done" aria-label="تغيير حالة المهمة">${task.done ? "✓" : ""}</button>
      <div>
        <div class="task-name">${escapeHtml(task.title)}</div>
        <div class="task-meta">${escapeHtml(task.time || "بدون وقت")} • ${escapeHtml(subjectName(task.subjectId) || "مهمة عامة")}</div>
      </div>
      <div class="task-actions">
        <button class="task-action" data-action="edit" title="تعديل">✎</button>
        <button class="task-action" data-action="delete" title="حذف">×</button>
      </div>
    </div>
  `;
}

function renderTasks(root) {
  document.getElementById("pageTitle").textContent = "كل مهامي";
  const sorted = [...data.tasks].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  root.innerHTML = `
    <div class="card">
      <div class="card-header"><h2>قائمة المهام</h2><button id="addTaskPage">+ إضافة مهمة</button></div>
      <div class="task-list">${sorted.length ? sorted.map(taskTemplate).join("") : `<div class="empty">لا توجد مهام بعد.</div>`}</div>
    </div>
  `;
  document.getElementById("addTaskPage").onclick = openTaskDialog;
  bindRowActions();
}

function renderSubjects(root) {
  document.getElementById("pageTitle").textContent = "المواد والمتراكمات";
  root.innerHTML = `
    <div class="card-header" style="padding:0 0 12px">
      <h2>إدارة المواد</h2>
      <div style="display:flex;gap:8px">
        <button class="primary-button" id="openBacklog" style="width:auto">رتّب المتراكم</button>
        <button class="primary-button" id="addSubject" style="width:auto">+ إضافة مادة</button>
      </div>
    </div>
    <div class="grid subject-grid">
      ${data.subjects.length ? data.subjects.map(subject => `
        <div class="card subject-card" style="--subject-color:${escapeHtml(subject.color)}">
          <div class="subject-top">
            <span class="subject-color" style="background:${escapeHtml(subject.color)}"></span>
            <div style="flex:1">
              <div class="subject-name">${escapeHtml(subject.name)}</div>
              <div class="subject-category">${escapeHtml(subject.category || "مادة دراسية")}</div>
            </div>
            <button class="task-action" data-edit-subject="${escapeHtml(subject.id)}">✎</button>
          </div>
          <div class="subject-hours"><span>المحتوى المتراكم</span><strong>${subject.hours} ساعات</strong></div>
          <div class="progress-track"><div class="progress-fill" style="width:${Math.max(8, Math.min(100, subject.hours * 7))}%"></div></div>
          <div class="subject-footer">
            <span>${subject.exam ? `امتحان: ${formatDate(subject.exam, true)}` : "بدون موعد امتحان"}</span>
            <button class="task-action" data-delete-subject="${escapeHtml(subject.id)}">حذف</button>
          </div>
        </div>
      `).join("") : `<div class="card empty">أضف المواد التي تريد متابعتها.</div>`}
    </div>
  `;
  document.getElementById("addSubject").onclick = openSubjectDialog;
  if (document.getElementById("openBacklog")) document.getElementById("openBacklog").onclick = openBacklogDialog;
  document.querySelectorAll("[data-edit-subject]").forEach(button => button.onclick = () => openSubjectDialog(button.dataset.editSubject));
  document.querySelectorAll("[data-delete-subject]").forEach(button => button.onclick = () => {
    data.subjects = data.subjects.filter(subject => subject.id !== button.dataset.deleteSubject);
    data.tasks.forEach(task => { if (task.subjectId === button.dataset.deleteSubject) task.subjectId = ""; });
    saveData(); render(); showToast("تم حذف المادة");
  });
}

function renderAI(root) {
  document.getElementById("pageTitle").textContent = "المساعد الذكي";
  const history = data.ai.history || [];
  const connected = data.ai.mode === "api";
  root.innerHTML = `
    <div class="ai-layout">
      <section class="card ai-chat">
        <div class="card-header">
          <div>
            <h2>اسألني عن يومك ودراستك</h2>
            <span class="ai-status">${connected ? "متصل بخدمة ذكاء اصطناعي" : "المساعد الذكي المحلي نشط"}</span>
          </div>
          <button id="clearAIHistory">مسح المحادثة</button>
        </div>
        <div class="ai-messages" id="aiMessages">
          ${history.length ? history.map(message => `
            <div class="ai-message ${message.role}">
              <small>${message.role === "user" ? "أنت" : "المساعد الذكي"}</small>${escapeHtml(message.content)}
            </div>
          `).join("") : `
            <div class="ai-message assistant">
              <small>المساعد الذكي</small>
              أهلاً ${escapeHtml(data.settings.name)} 👋 اكتب لي ما تريد إنجازَه، وسأرتب لك خطواته حسب جدولك وامتحاناتك ووقت النوم والاستيقاظ.
            </div>
          `}
        </div>
        <form class="ai-composer" id="aiForm">
          <input id="aiInput" required autocomplete="off" placeholder="مثال: عندي امتحان رياضيات خلال أسبوع..." />
          <button type="submit" aria-label="إرسال">➤</button>
        </form>
      </section>
      <aside class="ai-side">
        <div class="card ai-tip">
          <h3>اقتراحات جاهزة</h3>
          <button class="suggestion-chip" data-ai-prompt="رتب مهامي وامتحاناتي لليوم">رتّب مهامي لليوم</button>
          <button class="suggestion-chip" data-ai-prompt="اقترح خطة مراجعة للمواد المتراكمة">خطتي للمراجعة المتراكمة</button>
          <button class="suggestion-chip" data-ai-prompt="حلل وقتي واقترح جلسات تركيز مناسبة">حلل وقتي الدراسي</button>
          <button class="suggestion-chip" data-ai-prompt="أعطني خطة إنقاذ قبل الامتحان">خطة قبل الامتحان</button>
        </div>
        <div class="card ai-tip">
          <h3>بياناته الحالية</h3>
          <p>${data.tasks.length} مهمة • ${data.subjects.length} مادة • وقت استيقاظ ${escapeHtml(data.settings.wake)} • نوم ${escapeHtml(data.settings.sleep)}</p>
        </div>
      </aside>
    </div>
  `;

  document.getElementById("aiForm").onsubmit = event => {
    event.preventDefault();
    const input = document.getElementById("aiInput");
    sendAIMessage(input.value.trim());
    input.value = "";
  };
  document.querySelectorAll("[data-ai-prompt]").forEach(button => {
    button.onclick = () => sendAIMessage(button.dataset.aiPrompt);
  });
  document.getElementById("clearAIHistory").onclick = () => {
    data.ai.history = [];
    saveData();
    render();
  };
  const messages = document.getElementById("aiMessages");
  messages.scrollTop = messages.scrollHeight;
}

function renderStats(root) {
  document.getElementById("pageTitle").textContent = "تقدمك";
  const done = data.tasks.filter(task => task.done).length;
  const total = data.tasks.length;
  const week = [42, 70, 55, 82, 64, 48, 30];
  const labels = ["س", "ح", "ن", "ث", "ر", "خ", "ج"];
  const completion = total ? Math.round(done / total * 100) : 0;
  root.innerHTML = `
    <div class="grid">
      <div class="grid stats-grid">
        <div class="card stat-card"><div class="stat-label">المهام المنجزة</div><div class="stat-value">${done}</div></div>
        <div class="card stat-card"><div class="stat-label">إجمالي المهام</div><div class="stat-value">${total}</div></div>
        <div class="card stat-card"><div class="stat-label">مواد المتابعة</div><div class="stat-value">${data.subjects.length}</div></div>
      </div>
      <div class="card">
        <div class="card-header"><h2>نشاط الأسبوع</h2><span class="stat-label">بالدقائق</span></div>
        <div class="week-chart">
          ${week.map((height, index) => `<div class="bar-column"><div class="bar ${index === 4 ? "today" : ""}" style="height:${height}%"></div><span class="bar-label">${labels[index]}</span></div>`).join("")}
        </div>
      </div>
      <div class="card premium-insight">
        <div>
          <small>رؤية مجانية</small>
          <h2>${completion >= 70 ? "أنت في أفضل أوقات تركيزك" : "ثبّت جلسة تركيز أخرى لتقوية وتيرة الإنجاز"}</h2>
          <p>${completion}% من مهامك مكتملة. الخطة متاحة للتصدير بدون اشتراك.</p>
        </div>
        <button class="primary-button" id="exportPlan" style="width:auto">تصدير الخطة</button>
      </div>
    </div>
  `;
  if (document.getElementById("unlockInsights")) document.getElementById("unlockInsights").onclick = openPremiumDialog;
  if (document.getElementById("exportPlan")) document.getElementById("exportPlan").onclick = exportPlan;
}

function renderSettings(root) {
  document.getElementById("pageTitle").textContent = "الإعدادات";
  const status = getPremiumStatus();
  root.innerHTML = `
    <div class="card settings-grid">
      <div class="setting-row premium-setting">
        <div><label>الخطة</label><small id="premiumStatus">${status.active ? status.label : "تجربة أو اشتراك بريميوم"}</small></div>
        <button class="primary-button" id="openPremiumSettings" style="width:auto">${status.active ? "إدارة الاشتراك" : "عرض الخطط"}</button>
      </div>
      <div class="setting-row"><label for="nameSetting">اسمك</label><input id="nameSetting" value="${escapeHtml(data.settings.name)}" /></div>
      <div class="setting-row"><label for="wakeSetting">وقت الاستيقاظ</label><input id="wakeSetting" type="time" value="${escapeHtml(data.settings.wake)}" /></div>
      <div class="setting-row"><label for="sleepSetting">وقت النوم</label><input id="sleepSetting" type="time" value="${escapeHtml(data.settings.sleep)}" /></div>
      <div class="setting-row"><label>تنبيهات المتصفح</label><button class="primary-button" id="enableNotifications" style="width:auto">تفعيل التنبيهات</button></div>
      <div class="setting-row"><label>تثبيت التطبيق</label><button class="primary-button" id="installApp" style="width:auto">تثبيت على الهاتف</button></div>
      <div class="setting-row"><label>نسخة احتياطية من بياناتك</label><button class="primary-button" id="exportData" style="width:auto">تصدير البيانات</button></div>
      <div class="setting-row"><label>الخصوصية والبيانات</label><button class="primary-button" id="openPrivacy" style="width:auto">عرض التفاصيل</button></div>
      <div class="setting-row danger-setting"><label>حذف كل البيانات</label><button class="danger-button" id="deleteAllData" style="width:auto">حذف نهائي</button></div>
    </div>
  `;
  document.getElementById("nameSetting").onchange = event => { data.settings.name = event.target.value.trim() || "مستخدم"; saveData(); render(); };
  document.getElementById("wakeSetting").onchange = event => { data.settings.wake = event.target.value; saveData(); showToast("تم تحديث وقت الاستيقاظ"); };
  document.getElementById("sleepSetting").onchange = event => { data.settings.sleep = event.target.value; saveData(); showToast("تم تحديث وقت النوم"); };
  document.getElementById("enableNotifications").onclick = enableNotifications;
  document.getElementById("installApp").onclick = promptInstall;
  document.getElementById("exportData").onclick = exportAllData;
  document.getElementById("openPrivacy").onclick = openPrivacyDialog;
  document.getElementById("deleteAllData").onclick = deleteAllData;
  document.getElementById("openPremiumSettings").onclick = openPremiumDialog;
}

function bindRowActions() {
  document.querySelectorAll(".task-row").forEach(row => {
    row.querySelectorAll("[data-action]").forEach(button => {
      button.onclick = event => {
        event.stopPropagation();
        const task = data.tasks.find(item => item.id === row.dataset.taskId);
        if (!task) return;
        if (button.dataset.action === "done") {
          task.done = !task.done;
          if (task.done) data.completedMinutes += task.duration;
          else data.completedMinutes = Math.max(0, data.completedMinutes - task.duration);
        }
        if (button.dataset.action === "delete") data.tasks = data.tasks.filter(item => item.id !== task.id);
        if (button.dataset.action === "edit") openTaskDialog(task.id);
        saveData();
        render();
      };
    });
  });
  document.querySelectorAll("[data-go-subjects]").forEach(button => button.onclick = () => setView("subjects"));
}

function openBacklogDialog(subjectId = "") {
  syncBacklogOptions(subjectId);
  document.getElementById("backlogText").value = "";
  const subject = data.subjects.find(item => item.id === (subjectId || document.getElementById("backlogSubject").value));
  document.getElementById("backlogDeadline").value = subject?.exam || "";
  document.getElementById("backlogDialog").showModal();
}

function syncBacklogOptions(preferredId = "") {
  const select = document.getElementById("backlogSubject");
  if (!select) return;
  select.innerHTML = data.subjects.map(subject =>
    `<option value="${escapeHtml(subject.id)}">${escapeHtml(subject.name)}</option>`
  ).join("");
  if (preferredId && data.subjects.some(subject => subject.id === preferredId)) select.value = preferredId;
  else if (data.subjects[0]) select.value = data.subjects[0].id;
}

function addDays(iso, days) {
  const date = iso ? new Date(`${iso}T12:00:00`) : new Date(`${todayISO()}T12:00:00`);
  date.setDate(date.getDate() + days);
  const adjusted = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return adjusted.toISOString().slice(0, 10);
}

function parseBacklogLines(text) {
  return text
    .split(/\n|;/)
    .map(line => line.trim().replace(/^[\s•·*-]+/, "").replace(/^\d+\s*[.)-]\s*/, ""))
    .filter(Boolean)
    .map(line => {
      const durationMatch = line.match(/(\d+(?:[.,]\d+)?)\s*(?:ساعات|ساعة|ساعةً|hour|h|س)(?!\p{L})/iu);
      const minuteMatch = line.match(/(\d+(?:[.,]\d+)?)\s*(?:دقائق|دقيقة|min)(?!\p{L})/iu);
      let minutes = minuteMatch
        ? Math.round(Number(minuteMatch[1].replace(",", ".")))
        : durationMatch
          ? Math.round(Number(durationMatch[1].replace(",", ".")) * 60)
          : 45;
      minutes = Math.max(30, Math.min(minutes, 180));
      const cleanTitle = line
        .replace(/\s*[—–|-]\s*\d+(?:[.,]\d+)?\s*(?:ساعات|ساعة|دقائق|دقيقة|س|h).*$/iu, "")
        .replace(/\d+(?:[.,]\d+)?\s*(?:ساعات|ساعة|دقائق|دقيقة|س|h)/iu, "")
        .trim();
      return { title: cleanTitle || "مراجعة وممارسة", minutes };
    });
}

function openTaskDialog(taskId = "") {
  const task = data.tasks.find(item => item.id === taskId);
  document.getElementById("taskDialogTitle").textContent = task ? "تعديل المهمة" : "إضافة مهمة";
  document.getElementById("taskId").value = task?.id || "";
  document.getElementById("taskTitle").value = task?.title || "";
  document.getElementById("taskDate").value = task?.date || todayISO();
  document.getElementById("taskTime").value = task?.time || "";
  document.getElementById("taskSubject").value = task?.subjectId || "";
  document.getElementById("taskPriority").value = task?.priority || "medium";
  document.getElementById("taskDuration").value = task?.duration || 30;
  document.getElementById("taskDialog").showModal();
}

function openSubjectDialog(subjectId = "") {
  const subject = data.subjects.find(item => item.id === subjectId);
  document.getElementById("subjectId").value = subject?.id || "";
  document.getElementById("subjectName").value = subject?.name || "";
  document.getElementById("subjectCategory").value = subject?.category || "";
  document.getElementById("subjectColor").value = subject?.color || "#6c63ff";
  document.getElementById("subjectHours").value = subject?.hours || 2;
  document.getElementById("subjectExam").value = subject?.exam || "";
  document.getElementById("subjectDialog").showModal();
}

function syncSubjectOptions() {
  const select = document.getElementById("taskSubject");
  if (!select) return;
  const selected = select.value;
  select.innerHTML = `<option value="">بدون مادة</option>` + data.subjects.map(subject =>
    `<option value="${escapeHtml(subject.id)}">${escapeHtml(subject.name)}</option>`
  ).join("");
  select.value = selected;
}

function buildAIContext() {
  const unfinished = data.tasks.filter(task => !task.done).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const taskSummary = unfinished.slice(0, 20).map(task =>
    `- ${task.date} ${task.time || "بدون وقت"}: ${task.title} (${task.duration} دقيقة، أولوية ${task.priority})`
  ).join("\n");
  const subjectSummary = data.subjects.map(subject =>
    `- ${subject.name}: ${subject.hours} ساعات متراكمة، الامتحان ${subject.exam || "غير محدد"}`
  ).join("\n");
  return `بيانات المستخدم:\nالاسم: ${data.settings.name}\nالاستيقاظ: ${data.settings.wake}\nالنوم: ${data.settings.sleep}\n\nالمهام غير المنجزة:\n${taskSummary || "لا توجد مهام"}\n\nالمواد:\n${subjectSummary || "لا توجد مواد"}`;
}

function createLocalAIReply(message) {
  const lower = message.toLowerCase();
  const unfinished = data.tasks.filter(task => !task.done).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const todayTasks = unfinished.filter(task => task.date === todayISO());
  const urgentSubjects = [...data.subjects].sort((a, b) => b.hours - a.hours).slice(0, 3);

  if (lower.includes("امتحان") || lower.includes("خطة إنقاذ")) {
    const subject = urgentSubjects[0];
    if (!subject) return "أضف موادك ومواعيد امتحاناتها أولاً، ثم سأبني لك خطة مراجعة مرحلية.";
    return `خطة إنقاذ مقترحة لمادة ${subject.name}:\n1. خصص جلسة 45 دقيقة لفهم الدروس الأضعف.\n2. نفذ 45 دقيقة من الحل والتطبيق.\n3. راجع الأخطاء لمدة 30 دقيقة، وليس مجرد إعادة القراءة.\nالمتبقي حاليًا ${subject.hours} ساعات، وموعد الامتحان ${subject.exam ? formatDate(subject.exam) : "غير محدد"}.\nابدأ بأكثر موضوع تحتاجه، ثم أغلق المهمة فور إنهائها.`;
  }

  if (lower.includes("تحليل") || lower.includes("وقتي") || lower.includes("تركيز")) {
    const remaining = todayTasks.reduce((sum, task) => sum + task.duration, 0);
    return `تحليل وقتك:\n- لديك ${todayTasks.length} مهام مؤجلة لليوم بإجمالي ${remaining} دقيقة.\n- يقترح الجدول جلسات تركيز 25–45 دقيقة ثم استراحة قصيرة.\n- لا تضع أكثر من جلستين صعبتين قبل راحة حقيقية.\nأفضل وقت للبدء الآن هو تنفيذ المهمة الأقصر أولاً لإبناء زخم الإنجاز.`;
  }

  if (lower.includes("متراكم") || lower.includes("مراجعة")) {
    if (!urgentSubjects.length) return "لا توجد مواد متراكمة مسجلة حاليًا. أضف المواد والمحتوى المتراكم من صفحة المواد.";
    return `أولوياتك المقترحة:\n${urgentSubjects.map((subject, index) => `${index + 1}. ${subject.name} — ${subject.hours} ساعات متراكمة`).join("\n")}\nقسّم كل مادة إلى جلسات 45 دقيقة، وابدأ بالأقرب امتحانًا والأعلى تراكمًا.`;
  }

  const targetTasks = todayTasks.length ? todayTasks.slice(0, 5) : unfinished.slice(0, 5);
  if (!targetTasks.length) return "جداولك خالية حاليًا. أضف مهامك أو استخدم «اكتب المتراكم» لتحويلها إلى خطة يومية.";
  return `خطة مقترحة لك:\n${targetTasks.map((task, index) => `${index + 1}. ${task.time || "خلال اليوم"} — ${task.title} (${task.duration} دقيقة)`).join("\n")}\nابدأ بالمهمة الأعلى أولوية، وأكمل واحدة واحدة دون إضافة مهام جديدة قبل إنهاء قائمة البداية.`;
}

async function sendAIMessage(message) {
  data.ai.history = data.ai.history || [];
  data.ai.history.push({ role: "user", content: message });
  data.ai.mode = "local";
  saveData();
  render();

  await new Promise(resolve => setTimeout(resolve, 300));
  const reply = createLocalAIReply(message);

  data.ai.history.push({ role: "assistant", content: reply });
  saveData();
  render();
  if (activeView === "ai") {
    const messages = document.getElementById("aiMessages");
    if (messages) messages.scrollTop = messages.scrollHeight;
  }
}

function setView(view) {
  activeView = view;
  document.querySelector(".sidebar").classList.remove("open");
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function openPremiumDialog() {
  updatePremiumDialog();
  document.getElementById("premiumDialog").showModal();
}

function activatePremium() {
  const premium = data.premium;
  if (!premium.trialStartedAt) {
    const now = new Date();
    premium.trialStartedAt = now.toISOString();
    premium.trialEndsAt = new Date(now.getTime() + 5 * 24 * 60 * 60 * 1000).toISOString();
  }
  premium.active = isPremiumActive();
  saveData();
  updatePremiumUI();
  updatePremiumDialog();
  showToast("تم بدء التجربة لمدة 5 أيام");
}

function restorePremium() {
  premiumSyncStatus();
  updatePremiumUI();
  updatePremiumDialog();
  showToast("تم تحديث حالة الاشتراك");
}

function updatePremiumUI() {
  premiumSyncStatus();
  const status = getPremiumStatus();
  document.body.classList.toggle("premium-active", status.active);
  const name = document.getElementById("sidebarPlanName");
  const badge = document.getElementById("sidebarPlanBadge");
  if (name) name.textContent = status.active ? status.label : "التجربة أو الاشتراك";
  if (badge) badge.textContent = status.active ? "بريميوم" : "25 ج/شهر";
}

function getPremiumStatus() {
  const premium = data.premium || {};
  const now = Date.now();
  const subscriptionEnd = premium.subscriptionEndsAt ? new Date(premium.subscriptionEndsAt).getTime() : 0;
  if (subscriptionEnd > now) {
    return { active: true, label: "اشتراك نشط", kind: "subscription", days: Math.max(1, Math.ceil((subscriptionEnd - now) / 86400000)) };
  }
  const trialEnd = premium.trialEndsAt ? new Date(premium.trialEndsAt).getTime() : 0;
  if (trialEnd > now) {
    return { active: true, label: "تجربة مجانية", kind: "trial", days: Math.max(1, Math.ceil((trialEnd - now) / 86400000)) };
  }
  return { active: false, label: "انتهت التجربة", kind: "expired", days: 0 };
}

function isPremiumActive() {
  return getPremiumStatus().active;
}

function premiumSyncStatus() {
  data.premium.active = isPremiumActive();
  saveData();
}

function updatePremiumDialog() {
  const status = getPremiumStatus();
  const statusNode = document.getElementById("trialStatus");
  const activateButton = document.getElementById("activatePremium");
  if (!statusNode || !activateButton) return;
  if (status.kind === "trial") {
    statusNode.textContent = `التجربة نشطة — متبقي ${status.days} أيام`;
    activateButton.textContent = "التجربة مفعلة";
    activateButton.disabled = true;
  } else if (status.kind === "subscription") {
    statusNode.textContent = `اشتراكك نشط — متبقي ${status.days} أيام`;
    activateButton.textContent = "اشتراكك نشط";
    activateButton.disabled = true;
  } else if (status.kind === "expired") {
    statusNode.textContent = "انتهت التجربة المجانية — اشترك مقابل 25 جنيهًا شهريًا";
    activateButton.textContent = "اشترك الآن";
    activateButton.disabled = false;
  } else {
    statusNode.textContent = "متاح حاليًا تجربة مجانية لمدة 5 أيام";
  }
  const paymentPanel = document.getElementById("paymentPanel");
  if (paymentPanel) paymentPanel.style.display = "block";
}

function sendPaymentRequest() {
  const provider = document.getElementById("paymentProvider").value;
  const phone = document.getElementById("paymentPhone").value.trim();
  const reference = document.getElementById("paymentReference").value.trim();

  data.premium.paymentStatus = "pending";
  data.premium.paymentProvider = provider;
  data.premium.paymentPhone = phone;
  data.premium.paymentReference = reference;
  saveData();

  const requestId = `NZ-${Date.now().toString().slice(-8)}`;
  const message = [
    "مرحبًا، أريد تفعيل اشتراك نظّملي بريميوم.",
    `رقم الطلب: ${requestId}`,
    `الخطة: شهر واحد — 25 جنيهًا`,
    `وسيلة الدفع: ${provider}`,
    phone ? `رقم المرسل: ${phone}` : "رقم المرسل: سأرسل رقم التحويل مع الإيصال",
    reference ? `رقم العملية: ${reference}` : "رقم العملية: سأرسله مع الإيصال"
  ].join("\n");
  window.location.href = `https://wa.me/201040736683?text=${encodeURIComponent(message)}`;
  showToast("تم تجهيز طلب التفعيل، أرسل الرسالة من واتساب");
}

function exportPlan() {
  const lines = data.tasks
    .sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))
    .map(task => `${task.done ? "[تم]" : "[ ]"} ${task.date} ${task.time || "--:--"} — ${task.title} (${task.duration} دقيقة)`);
  const content = [
    "نظّملي — خطتي الشخصية",
    `تاريخ التصدير: ${formatDate(todayISO())}`,
    "",
    ...lines
  ].join("\n");
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `nazzamly-plan-${todayISO()}.txt`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("تم تصدير الخطة");
}

function exportAllData() {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `nazzamli-backup-${todayISO()}.json`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("تم تصدير نسخة احتياطية");
}

function openPrivacyDialog() {
  document.getElementById("privacyDialog").showModal();
}

function deleteAllData() {
  if (!window.confirm("سيتم حذف المهام والمواد والإعدادات والمحادثة نهائيًا من هذا الجهاز. هل تريد المتابعة؟")) return;
  localStorage.removeItem(STORAGE_KEY);
  sessionStorage.removeItem("nazzamly-ai-key");
  data = defaultData();
  saveData();
  setView("today");
  showToast("تم حذف كل بياناتك");
}

function formatTimer() {
  const minutes = Math.floor(remainingSeconds / 60).toString().padStart(2, "0");
  const seconds = (remainingSeconds % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function toggleTimer() {
  timerRunning = !timerRunning;
  if (timerRunning) {
    timer = setInterval(() => {
      remainingSeconds -= 1;
      if (remainingSeconds <= 0) {
        clearInterval(timer);
        timerRunning = false;
        remainingSeconds = 25 * 60;
        data.completedMinutes += 25;
        saveData();
        showToast("أحسنت! أكملت جلسة تركيز");
      }
      render();
    }, 1000);
  } else {
    clearInterval(timer);
  }
  render();
}

function resetTimer() {
  clearInterval(timer);
  timerRunning = false;
  remainingSeconds = 25 * 60;
  render();
}

let deferredInstallPrompt = null;
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  deferredInstallPrompt = event;
});

async function promptInstall() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice;
    deferredInstallPrompt = null;
  } else {
    showToast("من متصفح الهاتف: اختر مشاركة ← إضافة للشاشة الرئيسية");
  }
}

async function enableNotifications() {
  if (!("Notification" in window)) return showToast("هذا المتصفح لا يدعم التنبيهات");
  const permission = await Notification.requestPermission();
  showToast(permission === "granted" ? "تم تفعيل التنبيهات" : "لم يتم تفعيل التنبيهات");
}

function showToast(message) {
  const toast = document.getElementById("toast");
  toast.textContent = message;
  toast.classList.add("show");
  setTimeout(() => toast.classList.remove("show"), 2400);
}

document.getElementById("backlogForm").addEventListener("submit", event => {
  event.preventDefault();
  const subjectId = document.getElementById("backlogSubject").value;
  const subject = data.subjects.find(item => item.id === subjectId);
  if (!subject) return;

  const entries = parseBacklogLines(document.getElementById("backlogText").value);
  if (!entries.length) return showToast("اكتب سطرًا واحدًا على الأقل");

  const dailyMinutes = Number(document.getElementById("backlogDailyHours").value) * 60;
  const deadline = document.getElementById("backlogDeadline").value || subject.exam || "";
  const sessions = [];
  entries.forEach(entry => {
    let remaining = entry.minutes;
    let sessionNumber = 1;
    while (remaining > 0) {
      const duration = Math.min(remaining, 90);
      sessions.push({
        title: entry.minutes > 90 ? `${entry.title} — جلسة ${sessionNumber}` : entry.title,
        duration,
        priority: deadline ? "high" : "medium"
      });
      remaining -= duration;
      sessionNumber += 1;
    }
  });

  data.tasks = data.tasks.filter(task => !(task.backlogGenerated && task.subjectId === subjectId));

  let date = todayISO();
  let usedMinutes = 0;
  let slot = 0;
  const times = ["09:00", "11:30", "16:00", "19:00"];
  const deadlineDate = deadline && deadline >= todayISO() ? deadline : addDays(todayISO(), 14);
  let generatedCount = 0;

  sessions.forEach(session => {
    if (usedMinutes + session.duration > dailyMinutes) {
      date = addDays(date, 1);
      usedMinutes = 0;
      slot = 0;
    }
    if (date > deadlineDate) date = deadlineDate;

    data.tasks.push({
      id: `b${Date.now()}-${generatedCount}`,
      title: session.title,
      date,
      time: times[slot % times.length],
      subjectId,
      priority: session.priority,
      duration: session.duration,
      done: false,
      backlogGenerated: true
    });
    usedMinutes += session.duration;
    slot += 1;
    generatedCount += 1;
  });

  const totalHours = Math.ceil(sessions.reduce((sum, session) => sum + session.duration, 0) / 60);
  subject.hours = totalHours;
  if (deadline) subject.exam = deadline;
  saveData();
  document.getElementById("backlogDialog").close();
  render();
  showToast(`تم ترتيب ${generatedCount} جلسة موزعة حتى ${formatDate(deadlineDate, true)}`);
});

document.getElementById("closeBacklogDialog").onclick = () => document.getElementById("backlogDialog").close();

document.getElementById("taskForm").addEventListener("submit", event => {
  event.preventDefault();
  const id = document.getElementById("taskId").value;
  const task = {
    id: id || `t${Date.now()}`,
    title: document.getElementById("taskTitle").value.trim(),
    date: document.getElementById("taskDate").value,
    time: document.getElementById("taskTime").value,
    subjectId: document.getElementById("taskSubject").value,
    priority: document.getElementById("taskPriority").value,
    duration: Number(document.getElementById("taskDuration").value) || 30,
    done: id ? data.tasks.find(item => item.id === id)?.done || false : false
  };
  if (!task.title) return;
  if (id) data.tasks = data.tasks.map(item => item.id === id ? task : item);
  else data.tasks.push(task);
  saveData();
  document.getElementById("taskDialog").close();
  render();
  showToast(id ? "تم تعديل المهمة" : "تمت إضافة المهمة");
});

document.getElementById("subjectForm").addEventListener("submit", event => {
  event.preventDefault();
  const id = document.getElementById("subjectId").value;
  const subject = {
    id: id || `s${Date.now()}`,
    name: document.getElementById("subjectName").value.trim(),
    category: document.getElementById("subjectCategory").value.trim(),
    color: document.getElementById("subjectColor").value,
    hours: Number(document.getElementById("subjectHours").value) || 0,
    exam: document.getElementById("subjectExam").value
  };
  if (!subject.name) return;
  if (id) data.subjects = data.subjects.map(item => item.id === id ? subject : item);
  else data.subjects.push(subject);
  saveData();
  document.getElementById("subjectDialog").close();
  render();
  showToast(id ? "تم تعديل المادة" : "تمت إضافة المادة");
});

document.getElementById("closeTaskDialog").onclick = () => document.getElementById("taskDialog").close();
document.getElementById("closeSubjectDialog").onclick = () => document.getElementById("subjectDialog").close();
document.getElementById("closePremiumDialog").onclick = () => document.getElementById("premiumDialog").close();
document.getElementById("activatePremium").onclick = activatePremium;
document.getElementById("restorePremium").onclick = restorePremium;
document.getElementById("sendPaymentRequest").onclick = sendPaymentRequest;
document.getElementById("sidebarPlan").onclick = openPremiumDialog;
document.getElementById("topPremiumButton").onclick = openPremiumDialog;
document.getElementById("bottomPremiumButton").onclick = openPremiumDialog;

document.getElementById("copyPaymentNumber").onclick = async () => {
  try {
    await navigator.clipboard.writeText("01040736683");
    showToast("تم نسخ رقم التحويل");
  } catch {
    showToast("رقم التحويل: 01040736683");
  }
};

document.getElementById("directWhatsAppPayment").onclick = () => {
  document.getElementById("paymentPanel").scrollIntoView({ block: "nearest" });
  showToast("جارٍ فتح واتساب...");
};
document.getElementById("closePrivacyDialog").onclick = () => document.getElementById("privacyDialog").close();
document.getElementById("closePrivacyButton").onclick = () => document.getElementById("privacyDialog").close();

document.querySelectorAll("[data-view]").forEach(button => {
  button.addEventListener("click", () => setView(button.dataset.view));
});

document.getElementById("menuButton").onclick = () => {
  document.querySelector(".sidebar").classList.toggle("open");
};

document.getElementById("notificationButton").onclick = enableNotifications;

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js", { updateViaCache: "none" }).catch(() => {}));
}

render();
