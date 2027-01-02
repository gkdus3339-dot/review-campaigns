/* Dream — GitHub Pages interface. */
(function () {
  "use strict";

  const RN = window.RN;
  const Sync = window.ReviewNotesSync;
  const Todo = window.ReviewNotesTodo;
  const Diary = window.ReviewNotesDiary;
  const Later = Diary && window.ReviewNotesLater;
  const ImageReader = window.ReviewNotesImageReader;
  const workspaceNav = document.getElementById("workspace-nav");
  const view = document.getElementById("view");
  const nav = document.getElementById("nav");
  const toastRoot = document.getElementById("toast-root");

  if (!RN) {
    view.innerHTML = '<div class="card error-box"><p>앱 파일을 불러오지 못했습니다.</p></div>';
    return;
  }

  const FIELD_LABEL = {
    platform: "체험단",
    phone: "연락할 번호",
    business_name: "업체명",
    category: "카테고리",
    offer: "제공 내역",
    amount: "제공 금액",
    region: "주소/지역",
    visit_start: "방문 시작일",
    visit_end: "방문 종료일",
    visit_time_start: "방문 시작 시간",
    visit_time_end: "방문 종료 시간",
    visit_time_note: "방문 시간 안내",
    visit_date: "방문 예약일",
    deadline: "리뷰 마감일",
    won_date: "당첨일",
    keywords: "필수 키워드",
    mission: "미션",
    guide: "가이드 메모",
    campaign_url: "캠페인 링크",
    status: "상태",
  };

  const CAMPAIGN_STATUSES = ["당첨", "방문 완료", "리뷰 작성 완료"];
  const MAX_CAMPAIGN_PHOTOS = 10;

  const TITLES = {
    home: "Blog",
    new: "체험단 추가",
    edit: "캠페인 수정",
    list: "캠페인 목록",
    todo: "Todo",
    "todo-settings": "할 일 설정",
    diary: "Diary",
    "diary-write": "일기 쓰기",
    later: "Later",
    "later-write": "적어 두기",
    "later-item": "Later",
    calendar: "캘린더",
    stats: "절약 금액",
    settings: "설정",
    detail: "캠페인 상세",
  };

  const state = {
    ready: false,
    error: null,
    today: "",
    campaigns: [],
    platforms: RN.DEFAULT_PLATFORMS.slice(),
    toast: null,
    toastTimer: 0,
    statusTimer: 0,
    sync: null,
    syncBusy: false,
    syncStatus: "",
  };

  let currentKey = null;
  let viewState = {};
  const calendarViews = {
    calendar: { month: null, selected: null },
    todo: { month: null, selected: null },
    diary: { month: null, selected: null },
    later: { viewer: null, showDone: false, sheet: null, next: null },
  };
  let syncTimer;
  let syncPending = false;
  let backupStatus = "";
  let todoKeyboard = false;
  let todoDrag = null;
  const diaryUrls = new Map();
  const diaryLoads = new Map();

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (ch) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[ch]));
  }

  function linkify(text) {
    return String(text).split(/(https?:\/\/[^\s<>"']+)/gi).map((part) => {
      if (!/^https?:\/\//i.test(part)) return esc(part);
      const href = part.replace(/[),.;]+$/, "").replace(/[가-힣]+$/u, "");
      const trail = part.slice(href.length);
      if (!RN.isSafeUrl(href)) return esc(part);
      return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${esc(href)}</a>${esc(trail)}`;
    }).join("");
  }

  function telHref(phone) {
    const digits = String(phone).replace(/\D/g, "");
    return digits ? `tel:${digits}` : "";
  }

  function icon(size, body, sw, cls) {
    return `<svg class="${cls || ""}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${sw || 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }

  const icons = {
    home: (s) => icon(s, '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
    calendar: (s) => icon(s, '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>'),
    list: (s) => icon(s, '<path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/>'),
    chart: (s) => icon(s, '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
    plus: (s) => icon(s, '<path d="M12 5v14M5 12h14"/>'),
    settings: (s) => icon(s, '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
    check: (s) => icon(s, '<path d="m5 12.5 4.5 4.5L19 7.5"/>', 3),
    left: (s) => icon(s, '<path d="m15 18-6-6 6-6"/>'),
    right: (s) => icon(s, '<path d="m9 18 6-6-6-6"/>'),
    down: (s) => icon(s, '<path d="m6 9 6 6 6-6"/>', 2, "chev"),
    link: (s) => icon(s, '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>'),
    pin: (s) => icon(s, '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>'),
    search: (s) => icon(s, '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'),
    trash: (s) => icon(s, '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>'),
    pencil: (s) => icon(s, '<path d="m14 5 5 5M4 20l4-.8L20 7a2.8 2.8 0 0 0-4-4L4.8 16 4 20z"/>'),
    arrow: (s) => icon(s, '<path d="M4 12h15m-6-6 6 6-6 6"/>'),
    close: (s) => icon(s, '<path d="m6 6 12 12M18 6 6 18"/>'),
    folder: (s) => icon(s, '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
    star: (s) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="m12 4 2.4 5 5.5.7-4 3.8 1 5.5-4.9-2.7L7.1 19l1-5.5-4-3.8 5.5-.7z"/></svg>`,
    spark: (s) => icon(s, '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M5.6 5.6l2.8 2.8M15.6 15.6l2.8 2.8M5.6 18.4l2.8-2.8M15.6 8.4l2.8-2.8"/>'),
  };

  function boot() {
    try {
      const stored = RN.loadLocal();
      state.campaigns = stored.campaigns;
      state.sync = stored.sync || null;
      const platforms = state.sync ? stored.platforms : RN.ensurePlatform(stored.platforms, "링블");
      state.platforms = platforms.join("\n") === stored.platforms.join("\n") ? stored.platforms : RN.savePlatformsLocal(platforms);
      state.error = null;
    } catch (error) {
      state.error = error instanceof Error ? error.message : "불러오지 못했습니다";
    }
    state.today = RN.todayISO();
    state.ready = true;
  }

  function replaceCampaign(campaign) {
    state.campaigns = state.campaigns.map((item) => (item.id === campaign.id ? campaign : item));
    scheduleSync();
  }

  function findCampaign(id) {
    return state.campaigns.find((item) => item.id === id) || null;
  }

  function parseRoute() {
    const rawHash = location.hash.replace(/^#/, "");
    const q = rawHash.indexOf("?");
    const query = q >= 0 ? rawHash.slice(q + 1) : "";
    const pathPart = q >= 0 ? rawHash.slice(0, q) : rawHash;
    const parts = pathPart.split("/").filter(Boolean);
    const params = new URLSearchParams(query);
    const path = `/${parts.join("/")}`;
    if (parts.length === 0 && Todo) return { name: "todo", path: "/todo", params, id: null };
    if (parts[0] === "new") return { name: "new", path, params, id: null };
    if (parts[0] === "todo" && Todo) {
      return { name: parts[1] === "settings" ? "todo-settings" : "todo", path, params, id: null };
    }
    if (parts[0] === "diary" && Diary) {
      return { name: parts[1] === "write" ? "diary-write" : "diary", path, params, id: null };
    }
    if (parts[0] === "later" && Later) {
      return { name: { write: "later-write", item: "later-item" }[parts[1]] ?? "later", path, params, id: null };
    }
    if (parts[0] === "calendar") return { name: "calendar", path, params, id: null };
    if (parts[0] === "list") return { name: "list", path, params, id: null };
    if (parts[0] === "stats") return { name: "stats", path, params, id: null };
    if (parts[0] === "settings") return { name: "settings", path, params, id: null };
    if (parts[0] === "c" && parts[1] && parts[2] === "edit") {
      return { name: "edit", path, params, id: decodeURIComponent(parts[1]) };
    }
    if (parts[0] === "c" && parts[1]) return { name: "detail", path, params, id: decodeURIComponent(parts[1]) };
    return { name: "home", path: "/blog", params, id: null };
  }

  function freshView(route) {
    if (route.name === "new" || route.name === "edit") {
      const campaign = route.name === "edit" ? findCampaign(route.id) : null;
      if (route.name === "edit" && !campaign) return { missing: true, mode: "edit" };
      const initial = {};
      if (campaign) {
        for (const key of RN.CAMPAIGN_FIELDS) initial[key] = campaign[key];
      } else {
        Object.assign(initial, RN.emptyCampaign(state.today));
      }
      return {
        missing: false,
        mode: route.name === "edit" ? "edit" : "create",
        id: campaign ? campaign.id : null,
        form: initial,
        original: { ...initial },
        amountText: initial.amount != null ? initial.amount.toLocaleString("ko-KR") : "",
        auto: new Set(),
        beforeAutofill: new Map(),
        message: "",
        photos: [],
        photoNotice: "",
        parseNote: null,
        parseLoginUrl: null,
        saving: false,
        error: null,
      };
    }
    if (route.name === "list") {
      return {
        status: route.params.get("filter") === "unwritten" ? "unwritten" : "",
        platform: "",
        query: "",
        sort: "urgent",
      };
    }
    if (route.name === "diary") calendarViews.diary.pickYear = null;
    if (route.name === "later") calendarViews.later.sheet = null;
    if (route.name === "later-item") return { id: route.params.get("id"), viewer: null, sheet: null, next: null };
    if (route.name === "calendar" || route.name === "todo" || route.name === "diary" || route.name === "later") return calendarViews[route.name];
    if (route.name === "diary-write") return diaryForm(route);
    if (route.name === "later-write") return laterForm(route);
    if (route.name === "stats") return { open: null };
    if (route.name === "settings") return { list: state.platforms.slice(), name: "", status: null, syncCode: "", showSyncCode: false };
    if (route.name === "detail") return { copied: false, busy: false };
    return {};
  }

  function render() {
    clearTodoDrag();
    const routeKey = location.hash || "#/";
    const routeChanged = routeKey !== currentKey;
    const active = document.activeElement;
    const restoreFocus = !routeChanged && active?.id && (todoKeyboard || !active.classList?.contains("todo-title"));
    const focusId = restoreFocus ? active.id : "";
    const selection = !routeChanged && focusId && active && "selectionStart" in active
      ? [active.selectionStart, active.selectionEnd]
      : null;
    try {
      if (routeChanged) {
        viewState?.parseController?.abort();
        viewState?.photos?.forEach(({ url }) => URL.revokeObjectURL(url));
        currentKey = routeKey;
        viewState = freshView(parseRoute());
      }
      const route = parseRoute();
      const workspace = ["todo", "diary", "later"].find((name) => route.name.startsWith(name)) ?? "blog";
      if (workspaceNav && Todo) {
        workspaceNav.hidden = false;
        workspaceNav.innerHTML = workspaceNavHtml(workspace);
      }
      view.innerHTML = pageHtml(route);
      view.classList?.toggle("content--todo", workspace !== "blog");
      const sheet = document.getElementById("todo-sheet");
      sheet?.showModal();
      nav.hidden = workspace !== "blog";
      nav.innerHTML = nav.hidden ? "" : navHtml(route);
      if (workspace === "diary" || workspace === "later") afterDiaryRender();
      document.title = TITLES[route.name] || "Dream";
      if (routeChanged) window.scrollTo(0, 0);
      if (routeChanged && route.name === "later-write" && !viewState.item) document.getElementById("later-text")?.focus();
      if (focusId) {
        const el = document.getElementById(focusId);
        if (el) {
          el.focus();
          if (selection && el.setSelectionRange) {
            try { el.setSelectionRange(selection[0], selection[1]); } catch (error) { /* date inputs */ }
          }
        }
      }
    } catch (error) {
      view.innerHTML = errorBox(error instanceof Error ? error.message : "화면을 그리지 못했습니다");
    }
  }

  function replaceHash(hash) {
    history.replaceState(null, "", `${location.pathname}${location.search}${hash}`);
    render();
  }

  function pageHtml(route) {
    if (!state.ready) {
      return '<div class="stack"><div class="skeleton tall"></div><div class="skeleton"></div><div class="skeleton"></div></div>';
    }
    if (state.error) return errorBox(state.error);
    if (route.name === "home") return dashboard();
    if (route.name === "new" || route.name === "edit") return formPage();
    if (route.name === "list") return listPage();
    if (route.name === "todo") return calendarPage(true);
    if (route.name === "todo-settings") return todoSettingsPage();
    if (route.name === "diary") return diaryPage();
    if (route.name === "diary-write") return diaryWritePage();
    if (route.name === "later") return laterPage();
    if (route.name === "later-write") return laterWritePage();
    if (route.name === "later-item") return laterItemPage();
    if (route.name === "calendar") return calendarPage();
    if (route.name === "stats") return statsPage();
    if (route.name === "settings") return settingsPage();
    if (route.name === "detail") return detailPage(route.id);
    return dashboard();
  }

  function workspaceNavHtml(current) {
    return [["todo", "#/todo", "Todo"], ["diary", "#/diary", "Diary"], ["blog", "#/blog", "Blog"], ["later", "#/later", TITLES.later]]
      .filter(([name]) => (name !== "diary" || Diary) && (name !== "later" || Later))
      .map(([name, href, label]) => `<a id="workspace-${name}" href="${href}"${name === current ? ' aria-current="page"' : ""}><span>${label}</span></a>`)
      .join("");
  }

  function navHtml(route) {
    const tabs = [
      ["/blog", "홈", "home", false],
      ["/calendar", "캘린더", "calendar", false],
      ["/new", "추가", "plus", true],
      ["/list", "목록", "list", false],
      ["/stats", "통계", "chart", false],
    ];
    return tabs.map(([href, label, name, primary]) => {
      const active = href === "/blog" ? route.name === "home" : route.path.startsWith(href);
      return `<a href="#${href}" class="tab${active ? " active" : ""}${primary ? " primary" : ""}"${active ? ' aria-current="page"' : ""}><span class="tab-icon">${icons[name](primary ? 24 : 22)}</span><span class="tab-label">${label}</span></a>`;
    }).join("");
  }

  function errorBox(message) {
    return `<div class="card error-box"><p>${esc(message)}</p><button type="button" class="btn" data-action="reload">다시 시도</button></div>`;
  }

  function emptyBox(title, inner) {
    return `<div class="empty"><p class="empty-title">${esc(title)}</p>${inner || ""}</div>`;
  }

  function numHtml(text) {
    return esc(text).replace(/^[\d,]+/, '<span class="num">$&</span>');
  }

  function pageHeader(title, subHtml, actionHtml) {
    const action = actionHtml || settingsButton();
    return `<header class="page-header"><div><h1>${esc(title)}</h1>${subHtml ? `<p class="sub">${subHtml}</p>` : ""}</div>${action}</header>`;
  }

  function settingsButton(href = "#/settings") {
    return `<a href="${href}" class="icon-btn" aria-label="설정">${icons.settings(20)}</a>`;
  }

  function backButton() {
    return `<button type="button" class="icon-btn" data-action="back" aria-label="뒤로">${icons.left(20)}</button>`;
  }

  function displayCampaignStatus(status) {
    return status === "종료" ? "리뷰 작성 완료" : status === "취소" ? "" : status;
  }

  function campaignSource({ platform, category }) {
    const source = [platform, category].filter(Boolean).join(" · ");
    return source ? `<span class="cc-source">${esc(source)}</span>` : "";
  }

  function statusBadge(status) {
    const label = displayCampaignStatus(status);
    if (!label) return "";
    const cls = {
      "당첨": "s-won",
      "방문 완료": "s-visited",
      "리뷰 작성 완료": "s-reviewed",
    }[label] || "s-won";
    return `<span class="badge status ${cls}">${esc(label)}</span>`;
  }

  function ddayBadge(date, today) {
    const days = RN.diffDays(today, date);
    const tone = days < 0 ? "overdue" : days === 0 ? "today" : days <= 3 ? "soon" : "later";
    return `<span class="badge dday ${tone}">${esc(RN.dDayLabel(days))}</span>`;
  }

  function reviewToggle(campaign, compact) {
    if (campaign.status === "취소") return "";
    const done = RN.isReviewDone(campaign.status);
    return `<button type="button" role="switch" aria-checked="${done ? "true" : "false"}" aria-label="${esc(campaign.business_name)} 리뷰 작성 완료" class="review-toggle${done ? " on" : ""}${compact ? " compact" : ""}" data-action="review" data-id="${esc(campaign.id)}"><span class="box">${done ? icons.check(14) : ""}</span><span class="txt">리뷰 완료</span></button>`;
  }

  function campaignCard(campaign, today, { events = RN.upcomingEvents([campaign], today) } = {}) {
    const eventHtml = events.length
      ? events.map((event) => {
        const status = event.done
          ? '<span class="muted small">완료</span>'
          : ddayBadge(event.date, today) + (RN.diffDays(today, event.date) < 0 ? '<span class="overdue-text">지남</span>' : "");
        return `<p class="cc-event k-${event.kind}"><span class="cc-event-label">${esc(RN.EVENT_LABEL[event.kind])}</span><span>${esc(RN.formatShort(event.date))}</span>${status}</p>`;
      }).join("")
      : (campaign.visit_start || campaign.visit_end)
        ? `<p class="cc-event muted">방문 ${esc(RN.formatRange(campaign.visit_start, campaign.visit_end))}</p>`
        : "";
    const offerHtml = (campaign.offer || campaign.amount != null)
      ? `<p class="cc-offer">${campaign.offer ? `<span class="ellipsis">${esc(campaign.offer.split("\n")[0])}</span>` : ""}${campaign.amount != null ? `<span class="cc-amount">${esc(RN.formatWon(campaign.amount))}</span>` : ""}</p>`
      : "";
    return `<div class="campaign-card campaign-card--panel">
      <a class="cc-main" href="#/c/${encodeURIComponent(campaign.id)}">
        <div class="cc-meta">${statusBadge(campaign.status)}${campaignSource(campaign)}</div>
        <p class="cc-name">${esc(campaign.business_name)}</p>${eventHtml}${offerHtml}
      </a>${reviewToggle(campaign, true)}
    </div>`;
  }

  function dashboard() {
    const today = state.today;
    const date = RN.parseISO(today);
    const groups = RN.groupCampaignEvents(RN.upcomingEvents(state.campaigns, today));
    const scheduledIds = new Set(groups.map(({ campaign }) => campaign.id));
    const overdue = groups.filter(({ events }) => RN.diffDays(today, events[0].date) < 0);
    const soon = groups.filter(({ events }) => {
      const days = RN.diffDays(today, events[0].date);
      return days >= 0 && days <= 30;
    });
    const later = groups.length - overdue.length - soon.length;
    const unwritten = state.campaigns.filter((campaign) => RN.needsReview(campaign.status));
    const undated = unwritten.filter((campaign) => !campaign.deadline && !scheduledIds.has(campaign.id));
    const thisMonth = RN.monthlySavings(state.campaigns).get(RN.monthKey(today));
    let body = "";
    if (state.campaigns.length === 0) {
      body = emptyBox("아직 등록된 체험단이 없어요");
    } else {
      if (overdue.length) {
        body += `<section class="section"><h2 class="section-title danger">기한 지남 <span class="count">${overdue.length}</span></h2><div class="stack-sm campaign-card-stack">${overdue.map(({ campaign, events }) => campaignCard(campaign, today, { events })).join("")}</div></section>`;
      }
      body += `<section class="section"><h2 class="section-title">다가오는 일정 <span class="count">${soon.length}</span></h2>${soon.length === 0 ? '<p class="muted pad">앞으로 30일 안에 예정된 방문이나 마감이 없어요.</p>' : `<div class="stack-sm campaign-card-stack">${soon.map(({ campaign, events }) => campaignCard(campaign, today, { events })).join("")}</div>`}${later > 0 ? `<a href="#/calendar" class="more-link">이후 체험단 ${later}건 캘린더에서 보기 →</a>` : ""}</section>`;
      if (undated.length) {
        body += `<section class="section"><h2 class="section-title">날짜 미정 · 리뷰 미작성 <span class="count">${undated.length}</span></h2><div class="stack-sm campaign-card-stack">${undated.map((campaign) => campaignCard(campaign, today)).join("")}</div></section>`;
      }
      body += `<p class="muted small center">오늘 ${esc(RN.formatShort(today))} 기준 · 방문일과 리뷰 마감일이 가까운 순서</p>`;
    }
    const summary = `<div class="campaign-summary">
      <a href="#/stats">${date.getMonth() + 1}월 절약 <strong>${esc(RN.formatWon(thisMonth?.total ?? 0))}</strong></a>
      <a href="#/list?filter=unwritten">미작성 리뷰 <strong>${unwritten.length}건</strong></a>
    </div>`;
    const actions = `<div class="header-actions">${settingsButton()}<a href="#/new" class="quick-action" aria-label="체험단 추가">${icons.plus(20)}</a></div>`;
    const dateLabel = `${date.getMonth() + 1}월 ${date.getDate()}일 ${RN.WEEKDAYS[date.getDay()]}요일`;
    return `<div class="stack workspace-page workspace-home">${pageHeader(TITLES.home, dateLabel, actions)}${summary}${body}</div>`;
  }

  function field(opts) {
    const head = `<span class="field-label">${esc(opts.label)}${opts.required ? "<em>*</em>" : ""}${opts.auto ? '<span class="auto-tag">자동 입력</span>' : ""}${opts.hint ? `<span class="hint">${esc(opts.hint)}</span>` : ""}${opts.extra ? `<span class="field-extra">${opts.extra}</span>` : ""}</span>`;
    const cls = `field${opts.auto ? " auto" : ""}`;
    const attr = opts.autoKey ? ` data-auto="${esc(opts.autoKey)}"` : "";
    if (opts.group) return `<div class="${cls}" role="group" aria-label="${esc(opts.label)}"${attr}>${head}${opts.body}</div>`;
    return `<label class="${cls}"${attr}>${head}${opts.body}</label>`;
  }

  function choiceChips(options, current, action) {
    return `<div class="chips wrap">${options.map((option) => {
      const active = current === option ? " active" : "";
      return `<button type="button" class="chip-btn${active}" data-action="${action}" data-value="${esc(option)}">${esc(option)}</button>`;
    }).join("")}</div>`;
  }

  function campaignPasteEntry() {
    const { message, photos, photoNotice, parsing } = viewState;
    const disabled = parsing ? "disabled" : "";
    const canParse = !parsing && (message.trim() || photos.length);
    const previews = photos.length ? `<ul class="campaign-photos" aria-label="첨부한 사진">${photos.map(({ url, name }, index) =>
      `<li class="campaign-photo"><img src="${esc(url)}" alt="${esc(name)}"><button type="button" class="campaign-photo-remove" data-action="remove-campaign-photo" data-index="${index}" aria-label="사진 ${index + 1} 삭제" ${disabled}>${icons.close(15)}</button></li>`).join("")}</ul>` : "";
    return `<section class="paste-entry" aria-label="당첨 메시지 붙여넣기">
      <textarea id="paste-box" rows="7" aria-label="당첨 메시지" placeholder="당첨 메시지나 캠페인 안내를 붙여넣으세요. 캡처 사진도 함께 추가할 수 있어요." ${disabled}>${esc(message)}</textarea>
      <input id="campaign-photo-input" type="file" accept="image/*" multiple hidden ${disabled}>
      ${previews}
      <div class="row gap wrap">
        <button type="button" class="btn" data-action="add-campaign-photos" ${parsing || photos.length >= MAX_CAMPAIGN_PHOTOS ? "disabled" : ""}>사진 추가</button>
        <span class="muted small" aria-label="첨부 사진 ${photos.length}장, 최대 ${MAX_CAMPAIGN_PHOTOS}장">${photos.length}/${MAX_CAMPAIGN_PHOTOS}장</span>
        <button type="button" class="btn primary" id="parse-btn" data-action="parse" ${canParse ? "" : "disabled"}>${parsing ? "읽는 중..." : "작성하기"}</button>
      </div>
      ${photoNotice ? `<p class="small muted" role="status">${esc(photoNotice)}</p>` : ""}
    </section>`;
  }

  function campaignMissionText({ platform, mission }) {
    return platform === "데일리뷰" ? RN.displayDailyviewMission(mission) : mission;
  }

  function formPage() {
    if (viewState.missing) return `<div class="stack">${pageHeader(viewState.mode === "edit" ? "캠페인 수정" : "체험단 추가", "", backButton())}${emptyBox("캠페인을 찾을 수 없어요")}</div>`;
    const form = viewState.form;
    const auto = (key) => viewState.auto.has(key);
    const platforms = form.platform && !state.platforms.includes(form.platform) ? state.platforms.concat(form.platform) : state.platforms;
    const categories = form.category && !RN.CATEGORIES.includes(form.category) ? RN.CATEGORIES.concat(form.category) : RN.CATEGORIES.slice();
    const paste = campaignPasteEntry();
    const note = viewState.parseNote ? `<p class="parse-note" role="status">${icons.spark(16)} <span id="campaign-parse-status">${esc(viewState.parseNote)}</span></p>` : "";
    const login = viewState.parseLoginUrl && RN.isSafeUrl(viewState.parseLoginUrl)
      ? `<div class="stack-sm small"><a class="link" href="${esc(viewState.parseLoginUrl)}" target="_blank" rel="noopener noreferrer">캠페인 상세 열기</a><p class="muted">로그인 후 제공 내역과 일정이 보이는 화면을 캡처해 위에 추가한 뒤 작성하기를 눌러주세요.</p></div>`
      : "";
    const basics = `<section class="card fields">${field({
      label: "체험단",
      group: true,
      auto: auto("platform"),
      autoKey: "platform",
      hint: "카테고리와 별개예요",
      extra: '<a href="#/settings" class="link small">편집</a>',
      body: choiceChips(platforms, form.platform, "set-platform"),
    })}${field({
      label: "업체명",
      required: true,
      auto: auto("business_name"),
      autoKey: "business_name",
      body: `<input id="f-business_name" data-field="business_name" value="${esc(form.business_name)}" placeholder="예) 오늘도파스타" maxlength="120" required>`,
    })}${field({
      label: "카테고리",
      group: true,
      auto: auto("category"),
      autoKey: "category",
      body: choiceChips(categories, form.category, "set-category"),
    })}${field({
      label: "제공 내역",
      auto: auto("offer"),
      autoKey: "offer",
      body: `<textarea id="f-offer" data-field="offer" rows="2" placeholder="예) 2인 코스 + 음료" maxlength="1000">${esc(form.offer)}</textarea>`,
    })}${field({
      label: "제공 금액",
      auto: auto("amount"),
      autoKey: "amount",
      body: `<div class="input-suffix"><input id="f-amount" data-field="amount" inputmode="numeric" value="${esc(viewState.amountText)}" placeholder="" aria-label="제공 금액"><span>원</span></div>`,
    })}${field({
      label: "주소/지역",
      auto: auto("region"),
      autoKey: "region",
      body: `<input id="f-region" data-field="region" value="${esc(form.region)}" placeholder="예) 서울 마포구 동교로 123" maxlength="300">`,
    })}${field({
      label: "연락할 번호",
      auto: auto("phone"),
      autoKey: "phone",
      body: `<input id="f-phone" data-field="phone" type="text" inputmode="text" value="${esc(form.phone)}" placeholder="예) 010-1234-5678 또는 톡 링크" maxlength="300">${form.phone && RN.isSafeUrl(form.phone) ? `<a class="contact-link" href="${esc(form.phone)}" target="_blank" rel="noopener noreferrer">${esc(form.phone)}</a>` : ""}`,
    })}</section>`;
    const dates = `<section class="card fields">${field({
      label: "방문 가능 기간",
      auto: auto("visit_start") || auto("visit_end"),
      autoKey: "visit_start visit_end",
      body: `<div class="date-range"><input id="f-visit_start" data-field="visit_start" type="date" value="${esc(form.visit_start ?? "")}" aria-label="방문 시작일"><span>~</span><input id="f-visit_end" data-field="visit_end" type="date" value="${esc(form.visit_end ?? "")}" aria-label="방문 종료일"></div>`,
    })}${field({
      label: "방문 가능 시간",
      auto: auto("visit_time_start") || auto("visit_time_end"),
      autoKey: "visit_time_start visit_time_end",
      hint: "예) 11:00–15:00",
      body: `<div class="date-range"><input id="f-visit_time_start" data-field="visit_time_start" type="time" value="${esc(form.visit_time_start ?? "")}" aria-label="방문 시작 시간"><span>~</span><input id="f-visit_time_end" data-field="visit_time_end" type="time" value="${esc(form.visit_time_end ?? "")}" aria-label="방문 종료 시간"></div><input id="f-visit_time_note" data-field="visit_time_note" value="${esc(form.visit_time_note)}" placeholder="예) 평일, 주말 11:00–20:00 / 공휴일 방문 불가" maxlength="300">`,
    })}<div class="two-col">${field({
      label: "방문 예약일",
      auto: auto("visit_date"),
      autoKey: "visit_date",
      body: `<input id="f-visit_date" data-field="visit_date" type="date" value="${esc(form.visit_date ?? "")}">`,
    })}${field({
      label: "리뷰 마감일",
      auto: auto("deadline"),
      autoKey: "deadline",
      body: `<input id="f-deadline" data-field="deadline" type="date" value="${esc(form.deadline ?? "")}">`,
    })}</div>${field({
      label: "당첨일",
      auto: auto("won_date"),
      autoKey: "won_date",
      hint: "방문일이 없을 때 절약 금액 집계 기준",
      body: `<input id="f-won_date" data-field="won_date" type="date" value="${esc(form.won_date ?? "")}">`,
    })}${field({
      label: "상태",
      group: true,
      auto: auto("status"),
      autoKey: "status",
      body: choiceChips(CAMPAIGN_STATUSES, displayCampaignStatus(form.status), "set-status"),
    })}</section>`;
    const missionPreview = campaignMissionText(form);
    const notes = `<section class="card fields">${field({
      label: "필수 키워드",
      auto: auto("keywords"),
      autoKey: "keywords",
      hint: "쉼표로 구분",
      body: `<input id="f-keywords" data-field="keywords" value="${esc(form.keywords)}" placeholder="예) 연남동 맛집, 홍대 데이트" maxlength="1000">`,
    })}${field({
      label: "미션",
      auto: auto("mission"),
      autoKey: "mission",
      hint: "번호와 링크를 그대로 붙여 넣어요",
      body: `<textarea id="f-mission" data-field="mission" rows="8" placeholder="1. 제목에 키워드를 넣어 주세요" maxlength="8000">${esc(form.mission)}</textarea>${missionPreview ? `<div class="mission preview">${linkify(missionPreview)}</div>` : ""}`,
    })}${field({
      label: "가이드 메모",
      auto: auto("guide"),
      autoKey: "guide",
      body: `<textarea id="f-guide" data-field="guide" rows="4" placeholder="사진 장수, 필수 문구, 지도 첨부 등" maxlength="5000">${esc(form.guide)}</textarea>`,
    })}${field({
      label: "캠페인 링크",
      auto: auto("campaign_url"),
      autoKey: "campaign_url",
      body: `<input id="f-campaign_url" data-field="campaign_url" type="url" inputmode="url" value="${esc(form.campaign_url)}" placeholder="https://" maxlength="2000">`,
    })}${field({
      label: "작성한 리뷰 URL",
      body: `<input id="f-review_url" data-field="review_url" type="url" inputmode="url" value="${esc(form.review_url)}" placeholder="https://blog.naver.com/..." maxlength="2000">`,
    })}</section>`;
    const error = viewState.error ? `<p class="form-error" role="alert">${esc(viewState.error)}</p>` : "";
    return `<div class="stack">${pageHeader(viewState.mode === "edit" ? "캠페인 수정" : "체험단 추가", "", backButton())}<form id="campaign-form" data-form="campaign" class="stack form${viewState.mode === "create" ? " campaign-create" : ""}" autocomplete="off">${paste}${note}${login}${basics}${dates}${notes}${error}<div class="sticky-actions"><button type="submit" class="btn primary block" ${viewState.saving || viewState.parsing ? "disabled" : ""}>${viewState.saving ? "저장 중..." : viewState.mode === "edit" ? "수정 완료" : "저장하기"}</button></div></form></div>`;
  }

  function listPage() {
    const today = state.today;
    const q = viewState.query.trim().toLowerCase();
    const names = state.platforms.slice();
    for (const campaign of state.campaigns) {
      if (campaign.platform && !names.includes(campaign.platform)) names.push(campaign.platform);
    }
    let filtered = state.campaigns.filter((campaign) => {
      if (viewState.status === "unwritten" ? !RN.needsReview(campaign.status) : viewState.status && displayCampaignStatus(campaign.status) !== viewState.status) return false;
      if (viewState.platform && campaign.platform !== viewState.platform) return false;
      if (!q) return true;
      return [campaign.business_name, campaign.platform, campaign.category, campaign.offer, campaign.region, campaign.phone, campaign.keywords, campaign.mission, campaign.guide].join(" ").toLowerCase().includes(q);
    });
    if (viewState.sort !== "recent") {
      const next = new Map(filtered.map((campaign) => [campaign.id, RN.upcomingEvents([campaign], today)[0]?.date ?? null]));
      filtered = filtered.slice().sort((a, b) => {
        const da = next.get(a.id);
        const db = next.get(b.id);
        if (da && db) return da.localeCompare(db);
        if (da) return -1;
        if (db) return 1;
        return 0;
      });
    }
    const unwrittenCount = state.campaigns.filter((campaign) => RN.needsReview(campaign.status)).length;
    const chips = [{ value: "", label: "전체" }, { value: "unwritten", label: `미작성 리뷰 ${unwrittenCount}` }].concat(CAMPAIGN_STATUSES.map((status) => ({ value: status, label: status })));
    const chipHtml = chips.map((chip) => `<button type="button" class="chip-btn${viewState.status === chip.value ? " active" : ""}${chip.value === "unwritten" ? " warn" : ""}" data-action="list-status" data-value="${esc(chip.value)}">${esc(chip.label)}</button>`).join("");
    const options = names.map((name) => `<option value="${esc(name)}"${viewState.platform === name ? " selected" : ""}>${esc(name)}</option>`).join("");
    const list = filtered.length === 0
      ? emptyBox(state.campaigns.length ? "조건에 맞는 캠페인이 없어요" : "아직 등록된 캠페인이 없어요")
      : `<div class="stack-sm campaign-card-stack">${filtered.map((campaign) => campaignCard(campaign, today)).join("")}</div>`;
    return `<div class="stack campaign-list">${pageHeader("캠페인 목록", `전체 ${state.campaigns.length}건`)}<div class="search">${icons.search(18)}<input id="search-q" type="search" placeholder="업체명, 지역, 키워드 검색" value="${esc(viewState.query)}" aria-label="검색"></div><div class="chips scroll" role="group" aria-label="상태 필터">${chipHtml}</div><div class="row gap"><select id="filter-platform" class="select" aria-label="체험단"><option value="">모든 체험단</option>${options}</select><select id="filter-sort" class="select" aria-label="정렬"><option value="urgent"${viewState.sort === "urgent" ? " selected" : ""}>급한 순</option><option value="recent"${viewState.sort === "recent" ? " selected" : ""}>최근 등록순</option></select></div>${list}</div>`;
  }

  function calendarGrid(current, cell) {
    const [year, month] = current.split("-").map(Number);
    const first = new Date(year, month - 1, 1);
    const daysInMonth = new Date(year, month, 0).getDate();
    const cells = Array(first.getDay()).fill(null).concat(Array.from({ length: daysInMonth }, (_, index) => `${current}-${RN.pad(index + 1)}`));
    while (cells.length % 7) cells.push(null);
    const dows = RN.WEEKDAYS.map((name, index) => `<div class="cal-dow${index === 0 ? " sun" : index === 6 ? " sat" : ""}">${name}</div>`).join("");
    return `<div class="cal-grid">${dows}${cells.map((date) => date ? cell(date) : '<div class="cal-blank"></div>').join("")}</div>`;
  }

  function calendarPage(todoMode = false) {
    const today = state.today;
    const todoData = todoMode ? Todo.read() : null;
    const todoCategories = todoData ? Todo.categories(todoData) : [];
    const todosByDate = new Map();
    for (const task of todoData?.tasks ?? []) {
      if (task.deleted) continue;
      const tasks = todosByDate.get(task.workDate) ?? [];
      tasks.push(task);
      todosByDate.set(task.workDate, tasks);
    }
    const todoColors = new Map(todoCategories.map(({ id, color }) => [id, color]));
    const byDate = new Map();
    for (const event of todoMode ? [] : RN.campaignEvents(state.campaigns)) {
      const list = byDate.get(event.date) || [];
      list.push(event);
      byDate.set(event.date, list);
    }
    const current = viewState.month || RN.monthKey(today);
    const day = viewState.selected || today;
    const month = Number(current.slice(5));
    const grid = calendarGrid(current, (date) => {
      const list = byDate.get(date) || [];
      const dow = RN.parseISO(date).getDay();
      const tasks = todosByDate.get(date) ?? [];
      const remaining = tasks.filter((task) => !task.done).length;
      const colors = [...new Set(tasks.map((task) => todoColors.get(task.categoryId) ?? "#657087"))];
      const marks = colors.slice(0, 4).map((color) => `<i style="--todo-color:${esc(color)}"></i>`).join("");
      const badge = tasks.length ? `<span class="todo-day${remaining === 0 ? " complete" : ""}" aria-hidden="true"><span class="todo-dots">${marks}</span><span class="todo-day-count">${remaining === 0 ? icons.check(12) : remaining}</span></span>` : "";
      const summary = todoMode ? `할 일 ${tasks.length}건, 완료 ${tasks.length - remaining}건` : `체험단 일정 ${list.length}건`;
      const indicators = todoMode ? badge : campaignDateDots(list, date < today);
      return `<button type="button" class="cal-cell${date === today ? " today" : ""}${date === day ? " selected" : ""}${dow === 0 ? " sun" : dow === 6 ? " sat" : ""}" data-action="cal-day" data-date="${date}" aria-pressed="${date === day}" aria-label="${esc(RN.formatShort(date))} ${summary}"><span class="cal-num">${Number(date.slice(8))}</span>${indicators}</button>`;
    });
    const legend = todoMode ? "" : '<div class="cal-legend"><span><i class="dot k-visit"></i> 방문</span><span><i class="dot k-visitEnd"></i> 방문 기한</span><span><i class="dot k-deadline"></i> 리뷰 마감</span></div>';
    const calendar = `<div class="calendar">
      <div class="cal-head">
        <button type="button" class="icon-btn" data-action="cal-prev" aria-label="이전 달">${icons.left(18)}</button>
        <h2 class="cal-title" aria-label="${esc(RN.monthLabel(current))}">${numHtml(`${month}월`)}</h2>
        <button type="button" class="icon-btn" data-action="cal-next" aria-label="다음 달">${icons.right(18)}</button>
      </div>
      ${grid}
    </div>`;
    if (todoMode) {
      const tasks = todosByDate.get(day) ?? [];
      return `<div class="stack workspace-page workspace-home">${pageHeader(TITLES.todo, "", settingsButton("#/todo/settings"))}<div class="todo-workspace">${calendar}${todoAgenda(tasks, todoCategories)}</div></div>`;
    }

    const monthEvents = Array.from(byDate.values()).flat().filter((event) => event.date.startsWith(current));
    const visits = monthEvents.filter((event) => event.kind !== "deadline").length;
    const deadlines = monthEvents.filter((event) => event.kind === "deadline").length;
    const dayAgenda = RN.groupCampaignEvents(byDate.get(day) || []);
    const monthAgenda = RN.groupCampaignEvents(
      RN.upcomingEvents(state.campaigns, today).filter((event) => event.date.startsWith(current) && event.date >= day),
    );
    let agenda;
    if (dayAgenda.length === 0) {
      agenda = `<p class="muted pad">이 날의 체험단 일정은 없어요.</p>${monthAgenda.length ? `<h2 class="section-title">${Number(current.slice(5))}월 남은 일정 <span class="count">${monthAgenda.length}</span></h2><div class="stack-sm campaign-card-stack">${monthAgenda.map(({ campaign, events }) => campaignCard(campaign, today, { events })).join("")}</div>` : ""}`;
    } else {
      agenda = `<div class="stack-sm campaign-card-stack">${dayAgenda.map(({ campaign, events }) => campaignCard(campaign, today, { events })).join("")}</div>`;
    }
    return `<div class="stack workspace-page">${pageHeader("체험단 캘린더", `방문 ${visits}건 · 리뷰 마감 ${deadlines}건`)}<div>${calendar}${legend}</div><section class="section"><h2 class="section-title">${esc(RN.formatShort(day))}<span class="count">${dayAgenda.length}</span></h2>${agenda}</section></div>`;
  }

  function campaignDateDots(events, past) {
    if (events.length === 0) return "";
    const byKind = new Map();
    for (const event of events) {
      if (!byKind.has(event.kind) || !event.done) byKind.set(event.kind, event);
    }
    const dots = Array.from(byKind.values(), ({ kind, done }) =>
      `<i class="dot k-${kind}${done ? " done" : past ? " late" : ""}"></i>`,
    ).join("");
    return `<span class="cal-events" aria-hidden="true">${dots}</span>`;
  }

  function todoCategoryForm(canCancel = false) {
    return `
      <form class="todo-add" data-form="todo-category">
        <input id="todo-category" name="name" aria-label="카테고리 이름" placeholder="카테고리 이름" value="${esc(viewState.todoCategoryName)}" maxlength="30" required>
        <button type="submit" class="btn primary small">추가</button>
        ${canCancel ? '<button type="button" class="btn ghost small" data-action="todo-cancel">취소</button>' : ""}
      </form>`;
  }

  function todoSettingsPage() {
    const back = `<a href="#/todo" class="icon-btn" aria-label="할 일로 돌아가기">${icons.left(20)}</a>`;
    const categories = Todo.categories(Todo.read()).map((category) =>
      `<li class="todo-category" style="--todo-color:${esc(category.color)}"><h3><i aria-hidden="true"></i>${esc(category.name)}</h3></li>`,
    ).join("");
    const error = viewState.todoError ? `<p class="form-error" role="alert">${esc(viewState.todoError)}</p>` : "";
    return `<div class="stack">${pageHeader("할 일 설정", "", back)}<section class="card">
      <h2 class="card-title">카테고리</h2>
      <ul class="stack">${categories}</ul>
      ${todoCategoryForm()}${error}
    </section>${backupSettings()}</div>`;
  }

  function backupSettings() {
    return `<section class="card stack-sm">
      <h2 class="card-title">전체 기록 백업</h2>
      <p class="muted small">이 브라우저의 기록을 파일로 저장하거나, 다른 브라우저와 Dock 앱에서 가져올 수 있어요.</p>
      <button type="button" class="btn" data-action="backup-export">백업 파일 다운로드</button>
      <label class="field"><span class="field-label">백업 파일 가져오기</span><input id="backup-file" type="file" accept=".json,application/json"></label>
      <p class="muted small" role="status" id="backup-status">${esc(backupStatus)}</p>
    </section>`;
  }

  function showBackupStatus(message) {
    backupStatus = message;
    const status = document.getElementById("backup-status");
    if (status) status.textContent = message;
  }

  const readDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

  // Photos are added to the file one by one so a large diary never becomes one huge string.
  async function diaryBackupParts() {
    const parts = [];
    let missing = 0;
    const ids = Diary.photos.saved();
    for (const id of ids) {
      showBackupStatus(`사진을 모으는 중이에요. ${parts.length + missing + 1} / ${ids.size}`);
      let file = await Diary.photos.file(id);
      if (!file && Sync && await Sync.fetchPhoto(id).catch(() => false)) file = await Diary.photos.file(id);
      if (file) parts.push(`${parts.length ? "," : ""}${JSON.stringify(id)}:${JSON.stringify(await readDataUrl(new Blob([file.full], { type: "image/jpeg" })))}`);
      else missing += 1;
    }
    return { parts, missing };
  }

  async function downloadBackup() {
    const { campaigns, platforms } = RN.loadLocal();
    // The format keeps its first name so that older backup files still open.
    const backup = { format: "todo-blog-backup", version: 1, campaigns, platforms, todo: Todo.snapshot(Todo.read()) };
    if (Diary) backup.diary = Diary.snapshot(Diary.read());
    if (Later) backup.later = Later.snapshot(Later.read());
    const { parts, missing } = Diary ? await diaryBackupParts() : { parts: [], missing: 0 };
    showBackupStatus(missing ? `백업을 저장했어요. 사진 ${missing}장은 아직 이 기기에 없어서 빠졌어요.` : "백업을 저장했어요.");
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup).slice(0, -1), ',"diaryPhotos":{', ...parts, "}}"], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `dream-backup-${RN.todayISO()}.json`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Works for the diary ("entries") and the Later list ("items").
  async function restoreWithPhotos(store, field, imported, photos) {
    const current = store.read();
    const known = new Set(current[field].map((entry) => entry.id));
    const added = imported[field].filter((entry) => !known.has(entry.id));
    store.write({ [field]: current[field].concat(added), sync: { ...current.sync, pending: true } });
    const ids = new Set(added.flatMap((entry) => entry.photos ?? []));
    let done = 0;
    let missing = 0;
    for (const id of ids) {
      done += 1;
      if (done % 10 === 0) showBackupStatus(`사진을 넣는 중이에요. 이 화면을 닫지 마세요. ${done.toLocaleString("ko-KR")} / ${ids.size.toLocaleString("ko-KR")}`);
      const source = photos[id];
      if (await Diary.photos.file(id)) continue;
      try {
        if (!source.startsWith("data:image/jpeg;base64,")) throw new Error("사진 형식이 달라요.");
        await Diary.photos.store(id, Uint8Array.from(atob(source.slice(23)), (char) => char.charCodeAt(0)), "");
      } catch {
        missing += 1;
      }
    }
    return { count: added.filter((entry) => !entry.deleted).length, missing };
  }

  async function restoreBackup(file) {
    try {
      if (file.size > 400_000_000) throw new Error("백업 파일이 너무 커요.");
      const backup = JSON.parse(await file.text());
      if (backup?.format !== "todo-blog-backup" || backup.version !== 1 ||
          !Array.isArray(backup.campaigns) || !Array.isArray(backup.platforms) ||
          !Array.isArray(backup.todo?.tasks) || !Array.isArray(backup.todo?.categories)) {
        throw new Error("Dream에서 내려받은 백업 파일을 선택해 주세요.");
      }
      const imported = Todo.normalize(backup.todo);
      if (imported.tasks.length !== backup.todo.tasks.length || imported.categories.length !== backup.todo.categories.length) {
        throw new Error("할 일 기록이 올바르지 않은 백업이에요.");
      }
      const diary = Diary ? Diary.normalize(backup.diary) : { entries: [] };
      if (diary.entries.length !== (backup.diary?.entries?.length ?? 0)) throw new Error("일기 기록이 올바르지 않은 백업이에요.");
      const later = Later ? Later.normalize(backup.later) : { items: [] };
      if (Later && later.items.length !== (backup.later?.items?.length ?? 0)) throw new Error("Later 기록이 올바르지 않은 백업이에요.");
      const current = Todo.read();
      const merged = { ...current };
      for (const field of ["tasks", "categories"]) {
        const records = new Map(current[field].map((row) => [row.id, row]));
        for (const row of imported[field]) {
          if (!records.has(row.id)) records.set(row.id, row);
        }
        merged[field] = [...records.values()];
      }
      const count = merged.tasks.filter((task) => !task.deleted).length - current.tasks.filter((task) => !task.deleted).length;
      Todo.write({ ...merged, sync: { ...current.sync, pending: true } });
      let campaigns;
      try {
        campaigns = RN.restoreLocalBackup(backup.campaigns, backup.platforms);
      } catch (error) {
        Todo.write(current);
        throw error;
      }
      const entries = Diary ? await restoreWithPhotos(Diary, "entries", diary, backup.diaryPhotos ?? {}) : { count: 0, missing: 0 };
      const ideas = Later ? await restoreWithPhotos(Later, "items", later, backup.diaryPhotos ?? {}) : { count: 0, missing: 0 };
      const missing = entries.missing + ideas.missing;
      backupStatus = `할 일 ${count.toLocaleString("ko-KR")}건 · 일기 ${entries.count.toLocaleString("ko-KR")}건 · 체험단 ${campaigns.toLocaleString("ko-KR")}건 · ${TITLES.later} ${ideas.count.toLocaleString("ko-KR")}건을 추가했어요. 이미 있는 기록은 그대로 두었어요.${missing ? ` 사진 ${missing.toLocaleString("ko-KR")}장은 넣지 못했어요.` : ""}`;
      refreshSyncedData({ todo: true, diary: true, later: true });
      scheduleSync();
    } catch (error) {
      backupStatus = error instanceof SyntaxError ? "백업 파일을 읽지 못했어요." : error.message;
    }
    render();
  }

  function todoAgenda(tasks, categories) {
    const categoryEntry = viewState.todoCategory ? todoCategoryForm(true) : "";
    const groups = categories.map((category) => {
      const composer = viewState.todoCategoryId === category.id ? `
        <form class="todo-create" data-form="todo-create">
          <span class="todo-create-marker" aria-hidden="true"></span>
          <input id="todo-title" name="title" aria-label="${esc(category.name)} 할 일 입력" placeholder="할 일 입력" value="${esc(viewState.todoDraft)}" maxlength="200" enterkeyhint="done" required>
        </form>` : "";
      const categoryTasks = tasks.filter((task) => task.categoryId === category.id);
      const items = [false, true].map((done) => {
        const ordered = categoryTasks.filter((task) => task.done === done).sort(Todo.compareTaskOrder);
        return ordered.length ? `<div class="todo-order-group">${ordered.map((task) => todoRow(task)).join("")}</div>` : "";
      }).join("");
      return `<section class="todo-group" data-category-id="${esc(category.id)}" style="--todo-color:${esc(category.color)}">
        <div class="todo-category"><h3><i aria-hidden="true"></i>${esc(category.name)}</h3>
          <button type="button" class="todo-plus" data-action="todo-add" data-id="${esc(category.id)}" aria-label="${esc(category.name)} 할 일 추가" aria-expanded="${viewState.todoCategoryId === category.id}">${icons.plus(16)}</button>
        </div>${composer}${items}
      </section>`;
    }).join("");
    const completed = tasks.filter((task) => task.done).length;
    const activeTask = tasks.find((task) => task.id === viewState.todoSheet?.id);
    if (viewState.todoSheet && !activeTask) viewState.todoSheet = null;
    return `<section class="todo-agenda">
      <h2 class="todo-progress">남은 할 일 ${tasks.length - completed}개 · ${completed}/${tasks.length} 완료</h2>
      ${!activeTask && viewState.todoError ? `<p class="form-error" role="alert">${esc(viewState.todoError)}</p>` : ""}${categoryEntry}${groups}
      <button type="button" id="todo-category-add" class="todo-category-add" data-action="todo-category">${icons.plus(14)} 카테고리 추가</button>
      ${activeTask ? todoSheet(activeTask, categories) : ""}
    </section>`;
  }

  function todoRow(task) {
    return `<div class="todo-row${task.done ? " done" : ""}" data-todo-id="${esc(task.id)}">
      <button type="button" class="todo-check" role="checkbox" aria-checked="${task.done}" aria-label="${esc(task.title)} 완료" data-action="todo-toggle" data-id="${esc(task.id)}">${task.done ? icons.check(14) : ""}</button>
      <button type="button" id="todo-row-${esc(task.id)}" class="todo-title" data-action="todo-menu" data-id="${esc(task.id)}" aria-haspopup="dialog">${esc(task.title)}${task.deadline ? `<span class="todo-deadline">마감 ${esc(RN.formatShort(task.deadline))}</span>` : ""}</button>
      <button type="button" class="todo-grip" id="todo-grip-${esc(task.id)}" data-action="todo-reorder" aria-label="${esc(task.title)} 위치 변경 (위·아래 방향키)">${icon(16, '<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01"/>', 3)}</button>
    </div>`;
  }

  function todoSheet(task, categories) {
    const { mode, draft } = viewState.todoSheet;
    const id = esc(task.id);
    let actions;
    if (mode === "edit") {
      const options = categories.map(({ id, name }) => `<option value="${esc(id)}"${id === draft.categoryId ? " selected" : ""}>${esc(name)}</option>`).join("");
      actions = `<form class="todo-edit" data-form="todo-edit">
        <label class="field"><span class="field-label">할 일</span><input id="todo-edit-title" data-todo-field="title" name="title" value="${esc(draft.title)}" maxlength="200" required autofocus></label>
        <label class="field"><span class="field-label">카테고리</span><select id="todo-edit-category" data-todo-field="categoryId" name="categoryId">${options}</select></label>
        <div class="todo-dates">
          <label class="field"><span class="field-label">작업일</span><input id="todo-edit-workdate" type="date" data-todo-field="workDate" name="workDate" value="${esc(draft.workDate)}" required></label>
          <label class="field"><span class="field-label">마감일</span><input id="todo-edit-deadline" type="date" data-todo-field="deadline" name="deadline" value="${esc(draft.deadline)}"></label>
        </div>
        <div class="todo-sheet-footer"><button type="button" class="btn ghost" data-action="todo-menu" data-id="${id}">취소</button><button type="submit" class="btn primary">저장</button></div>
      </form>`;
    } else if (mode === "move") {
      actions = `<form class="todo-edit" data-form="todo-move">
        <label class="field"><span class="field-label">옮길 날짜</span><input id="todo-move-date" type="date" data-todo-field="workDate" name="workDate" value="${esc(draft.workDate)}" required autofocus></label>
        <div class="todo-sheet-footer"><button type="button" class="btn ghost" data-action="todo-menu" data-id="${id}">취소</button><button type="submit" class="btn primary">옮기기</button></div>
      </form>`;
    } else if (mode === "category") {
      const choices = categories.map((category) => {
        const current = category.id === task.categoryId;
        return `<li><button type="button" class="todo-choice" data-action="todo-category-move" data-id="${id}" data-category="${esc(category.id)}" style="--todo-color:${esc(category.color)}"${current ? " disabled" : ""}><i aria-hidden="true"></i><span>${esc(category.name)}</span>${current ? "<small>지금 카테고리</small>" : ""}</button></li>`;
      }).join("");
      actions = `<p class="field-label" id="todo-choices-label">옮길 카테고리</p>
        <ul class="todo-choices" aria-labelledby="todo-choices-label">${choices}</ul>
        <button type="button" class="btn ghost" data-action="todo-menu" data-id="${id}">취소</button>`;
    } else {
      actions = `<div class="todo-sheet-actions">
        <button type="button" class="todo-sheet-command" data-action="todo-edit" data-id="${id}">${icons.pencil(19)} 수정하기</button>
        <button type="button" class="todo-sheet-command danger-text" data-action="todo-delete" data-id="${id}">${icons.trash(19)} 삭제하기</button>
        <button type="button" class="todo-sheet-command" data-action="todo-tomorrow" data-id="${id}">${icons.arrow(19)} 내일 하기</button>
        <button type="button" class="todo-sheet-command" data-action="todo-move" data-id="${id}">${icons.calendar(19)} 다른 날 하기</button>
        <button type="button" class="todo-sheet-command wide" data-action="todo-category-choose" data-id="${id}">${icons.folder(19)} 카테고리 옮기기</button>
      </div>`;
    }
    return `<dialog id="todo-sheet" class="todo-sheet" aria-labelledby="todo-sheet-title">
      <div class="todo-sheet-body">
        <header class="todo-sheet-head"><h3 id="todo-sheet-title">${esc(task.title)}</h3><button type="button" class="icon-btn" data-action="todo-close" aria-label="메뉴 닫기">${icons.close(20)}</button></header>
        ${viewState.todoError ? `<p class="form-error" role="alert">${esc(viewState.todoError)}</p>` : ""}${actions}
      </div>
    </dialog>`;
  }

  /* Diary */

  const diaryCount = (length, max = Diary.MAX_TEXT) => `${length.toLocaleString("ko-KR")} / ${max.toLocaleString("ko-KR")}`;

  function diaryDateHtml(date) {
    const day = RN.parseISO(date).getDay();
    return `<span class="diary-num">${Number(date.slice(8))}</span><span class="diary-weekday">${RN.WEEKDAYS[day]}요일</span>${date === state.today ? '<span class="diary-today">오늘</span>' : ""}`;
  }

  function diaryImg(id, size, alt = "") {
    const url = diaryUrls.get(id)?.[size];
    return `<img data-diary-photo="${esc(id)}" data-size="${size}"${url ? ` src="${url}"` : ""} alt="${esc(alt)}" draggable="false">`;
  }

  function diaryMoods(moods, size) {
    return moods.filter((id) => Diary.moodById.has(id)).map((id) => Diary.moodFace(id, size)).join("");
  }

  function diaryPage() {
    const today = state.today;
    const current = viewState.month || RN.monthKey(today);
    const day = viewState.selected || today;
    const entries = Diary.list();
    const byDate = new Map();
    for (const entry of entries) byDate.set(entry.date, (byDate.get(entry.date) ?? []).concat(entry));
    const written = entries.filter((entry) => entry.date.startsWith(current)).length;
    const grid = calendarGrid(current, (date) => {
      const list = byDate.get(date) ?? [];
      const entry = list.find((item) => item.photos.length) ?? list[0];
      const special = list.some((item) => item.special);
      const names = list.flatMap((item) => item.moods).map((id) => Diary.moodById.get(id)?.name).filter(Boolean);
      const label = [`${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`, entry ? "일기 있음" : "일기 없음", special ? "특별한 날" : "", ...names].filter(Boolean).join(", ");
      let tile = "";
      if (entry?.photos.length) {
        tile = `${diaryImg(entry.photos[0], "thumb")}<span class="diary-tile-moods">${diaryMoods(entry.moods, 20)}</span>`;
      } else if (entry?.moods.length) {
        tile = `<span class="diary-tile-faces n${entry.moods.length}">${diaryMoods(entry.moods, 44)}</span>`;
      } else if (entry) {
        tile = '<span class="diary-tile-text"><i></i><i></i><i></i></span>';
      }
      const classes = ["diary-cell", date === today && "today", date === day && "selected", entry && "written",
        entry?.photos.length && "photo", special && "special", date > today && "future"].filter(Boolean).join(" ");
      return `<button type="button" class="${classes}" id="diary-day-${date}" data-action="cal-day" data-date="${date}" aria-pressed="${date === day}" aria-label="${esc(label)}"><span class="diary-cell-num">${Number(date.slice(8))}</span><span class="diary-tile">${tile}${special ? `<span class="diary-star">${icons.star(10)}</span>` : ""}</span></button>`;
    });
    return `<div class="diary"><header class="diary-head">
        <h1><button type="button" id="diary-month" class="diary-month" data-action="diary-month-open" aria-expanded="${Boolean(viewState.pickYear)}" aria-label="${esc(RN.monthLabel(current))}, 다른 달로 가기"><span class="diary-num">${Number(current.slice(5))}</span><span class="diary-weekday">월</span><small>${current.slice(0, 4)}${icons.down(14)}</small></button></h1>
        ${viewState.pickYear ? diaryMonths(current, entries) : ""}
        <div class="diary-month-nav"><button type="button" id="diary-prev" data-action="cal-prev" aria-label="이전 달">${icons.left(18)}</button><button type="button" id="diary-next" data-action="cal-next" aria-label="다음 달">${icons.right(18)}</button></div>
      </header>
      <div class="todo-workspace">
        <section aria-label="월간 일기">${grid}<p class="diary-written">${written ? `이번 달에 ${written}일을 기록했어요.` : "이번 달 기록은 아직 없어요."}</p></section>
        <section class="diary-day">${diaryDay(day, byDate.get(day) ?? [])}</section>
      </div>${diaryViewer(entries)}</div>`;
  }

  // One year at a time; months with a diary stand out and show how many.
  function diaryMonths(current, entries) {
    const year = viewState.pickYear;
    const thisMonth = RN.monthKey(state.today);
    const shown = Number(current.slice(0, 4));
    const first = Math.min(shown, Number((entries[0]?.date ?? state.today).slice(0, 4)));
    const last = Math.max(shown, Number(thisMonth.slice(0, 4)));
    const counts = new Map();
    for (const { date } of entries) counts.set(date.slice(0, 7), (counts.get(date.slice(0, 7)) ?? 0) + 1);
    const months = Array.from({ length: 12 }, (_, index) => {
      const key = `${year}-${String(index + 1).padStart(2, "0")}`;
      const count = counts.get(key);
      const classes = [count && "written", key === thisMonth && "today"].filter(Boolean).join(" ");
      return `<button type="button" id="diary-pick-${key}" class="${classes}" data-action="diary-month-pick" data-month="${key}"${key === current ? ' aria-current="true"' : ""}${key > thisMonth && key !== current ? " disabled" : ""}>${index + 1}월${count ? `<small>${count}개</small>` : ""}</button>`;
    }).join("");
    const turn = (id, to, label, mark) => `<button type="button" id="diary-year-${id}" data-action="diary-month-year" data-year="${to}" aria-label="${label}"${to < first || to > last ? " disabled" : ""}>${mark}</button>`;
    return `<button type="button" class="diary-picker-away" data-action="diary-month-close" tabindex="-1" aria-label="달 고르기 닫기"></button>
        <div class="diary-picker" role="dialog" aria-label="달 고르기">
          <div class="diary-picker-year">${turn("prev", year - 1, "이전 해", icons.left(18))}<strong aria-live="polite">${year}년</strong>${turn("next", year + 1, "다음 해", icons.right(18))}</div>
          <div class="diary-picker-months">${months}</div>
        </div>`;
  }

  function diaryDay(day, entries) {
    if (entries.length) return entries.map(diaryEntry).join("");
    const draft = Diary.readDrafts()[`new:${day}`];
    const future = day > state.today;
    const message = future ? "아직 오지 않은 날이에요."
      : draft ? "쓰다 만 일기가 있어요."
        : day === state.today ? "오늘은 어떤 하루였나요?" : "이날은 아직 비어 있어요.";
    return `<header class="diary-date">${diaryDateHtml(day)}</header>
      <div class="diary-empty"><p>${message}</p>${future ? "" : `<a class="diary-pen" id="diary-pen" href="#/diary/write?date=${day}">${icons.pencil(20)} ${draft ? "이어서 쓰기" : "추가하기"}</a>`}</div>`;
  }

  function diaryEntry(entry) {
    const names = entry.moods.map((id) => Diary.moodById.get(id)?.name).filter(Boolean);
    const photos = entry.photos.map((id, index) =>
      `<button type="button" data-action="diary-view" data-id="${esc(entry.id)}" data-index="${index}" aria-label="사진 ${index + 1} 크게 보기">${diaryImg(id, "full")}</button>`).join("");
    return `<article class="diary-entry${entry.special ? " special" : ""}">
      ${entry.special ? `<p class="diary-special-tag">${icons.star(13)} 특별한 날</p>` : ""}
      <header class="diary-date">${diaryDateHtml(entry.date)}<span class="diary-entry-moods" role="img" aria-label="${esc(names.join(", "))}">${diaryMoods(entry.moods, 40)}</span></header>
      ${photos ? `<div class="diary-photos ${entry.photos.length > 3 ? "many" : `n${entry.photos.length}`}">${photos}</div>` : ""}
      ${entry.text ? `<p class="diary-text">${entry.text.split(/(#[^\s#]+)/).map((part, index) => index % 2 ? `<span>${esc(part)}</span>` : esc(part)).join("")}</p>` : ""}
      <a class="diary-pill" href="#/diary/write?id=${encodeURIComponent(entry.id)}">${icons.pencil(16)} 수정하기</a>
    </article>`;
  }

  function diaryViewer(entries) {
    const open = viewState.viewer;
    const entry = open && entries.find((item) => item.id === open.id);
    if (!entry?.photos.length) return "";
    return `<dialog id="diary-viewer" class="diary-viewer" aria-label="사진 크게 보기">
      <button type="button" class="diary-viewer-close" data-action="diary-view-close" aria-label="닫기">${icons.close(24)}</button>
      <div class="diary-viewer-strip">${entry.photos.map((id, index) => `<div>${diaryImg(id, "full", `사진 ${index + 1}`)}</div>`).join("")}</div>
    </dialog>`;
  }

  function diaryForm(route) {
    const entries = Diary.list();
    const asked = route.params.get("date");
    const day = RN.isValidISO(asked) && asked <= RN.todayISO() ? asked : RN.todayISO();
    const entry = route.params.get("id")
      ? entries.find((item) => item.id === route.params.get("id"))
      : entries.find((item) => item.date === day);
    if (route.params.get("id") && !entry) return { missing: true };
    const key = entry ? entry.id : `new:${day}`;
    const base = entry ?? { date: day, text: "", moods: [], photos: [], special: false };
    const draft = Diary.readDrafts()[key];
    const { date, text, moods, photos, special } = { ...base, ...draft };
    return { key, entry, base, limit: Diary.limits(entry), date, text, moods, photos, special, restored: Boolean(draft), error: "", conflict: "", adding: false };
  }

  const diaryFields = ({ date, text, moods, photos, special }) => ({ date, text, moods, photos, special });
  const diaryEmpty = (form) => !form.text.trim() && !form.moods.length && !form.photos.length && !form.special;

  const laterFields = ({ text, note, links, photos, steps }) => ({ text, note, links: links.filter((link) => link.trim()), photos, steps: steps.filter((step) => step.text.trim()) });
  const laterEmpty = (form) => !form.text.trim() && !form.note.trim() && !form.photos.length && !form.links.some((link) => link.trim()) && !form.steps.some((step) => step.text.trim());

  // The Later form shares the diary's drafts and photo handling.
  const formFields = (form) => form.later ? laterFields(form) : diaryFields(form);

  function keepDiaryDraft() {
    const same = JSON.stringify(formFields(viewState)) === JSON.stringify(formFields(viewState.base));
    const empty = viewState.later ? !viewState.item && laterEmpty(viewState) : !viewState.entry && diaryEmpty(viewState);
    const draft = same || empty ? null : formFields(viewState);
    try {
      Diary.writeDraft(viewState.key, draft);
    } catch {
      viewState.error = "이 기기의 저장 공간이 부족해요. 쓰던 글을 복사해 두세요.";
    }
  }

  function photoSection(form, hint) {
    const photos = form.photos.map((id, index) => `<li>${diaryImg(id, "thumb", `사진 ${index + 1}`)}<button type="button" data-action="diary-photo-remove" data-id="${esc(id)}" aria-label="사진 ${index + 1} 빼기">${icons.close(14)}</button></li>`).join("");
    const max = form.limit?.photos ?? Later.MAX_PHOTOS;
    const adder = form.photos.length < max
      ? `<li><label class="diary-photo-add${form.adding ? " busy" : ""}">${icons.plus(20)}<span>${form.adding ? "넣는 중" : "사진"}</span><input id="diary-photo-input" type="file" accept="image/*" multiple aria-label="사진 추가"${form.adding ? " disabled" : ""}></label></li>` : "";
    return `<section><h2>사진 <small>${form.photos.length} / ${max}</small></h2><ul class="diary-photo-slots">${photos}${adder}</ul>${form.photos.length > 1 ? `<p class="diary-hint">${hint}</p>` : ""}</section>`;
  }

  function diaryWritePage() {
    if (viewState.missing) return `<div class="diary">${emptyBox("일기를 찾을 수 없어요", '<a class="btn" href="#/diary">다이어리로</a>')}</div>`;
    const form = viewState;
    const full = form.moods.length >= Diary.MAX_MOODS;
    const moods = Diary.moods.map((mood) => {
      const on = form.moods.includes(mood.id);
      return `<button type="button" id="diary-mood-${mood.id}" class="diary-mood${full && !on ? " dim" : ""}" data-action="diary-mood" data-id="${mood.id}" aria-pressed="${on}">${Diary.moodFace(mood.id, 44)}<span>${mood.name}</span></button>`;
    }).join("");
    return `<form class="diary diary-write" data-form="diary" novalidate>
      <header class="diary-write-head"><a class="icon-btn" href="#/diary" aria-label="다이어리로 돌아가기">${icons.left(22)}</a>
        ${form.entry ? `<button type="button" class="icon-btn danger-text" data-action="diary-delete" aria-label="일기 삭제">${icons.trash(19)}</button>` : ""}</header>
      <label class="diary-date diary-date-edit">${diaryDateHtml(form.date)}<span class="diary-date-month">${form.date.slice(0, 4)}년 ${Number(form.date.slice(5, 7))}월 ${icons.down(16)}</span>
        <input id="diary-date" type="date" value="${form.date}" max="${RN.todayISO()}" aria-label="일기 날짜 바꾸기" required></label>
      ${form.restored ? '<p class="diary-note">쓰다 만 내용을 불러왔어요. <button type="button" data-action="diary-discard">지우고 처음부터</button></p>' : ""}
      ${form.conflict ? `<p class="diary-note" role="alert">${esc(form.conflict.message)} <a href="${esc(form.conflict.href)}">그날 일기 열기</a></p>` : ""}
      <section><h2>감정 <small>${form.moods.length} / ${Diary.MAX_MOODS}</small></h2><div class="diary-moods">${moods}</div></section>
      ${photoSection(form, "첫 번째 사진이 달력에 보여요.")}
      <section><h2><label for="diary-text">기록</label> <small id="diary-count">${diaryCount(form.text.length, form.limit.text)}</small></h2>
        <textarea id="diary-text" maxlength="${form.limit.text}" placeholder="있었던 일을 한 줄만 적어도 좋아요." rows="6">${esc(form.text)}</textarea></section>
      <button type="button" id="diary-special" class="diary-special" role="switch" aria-checked="${form.special}" data-action="diary-special"><span class="diary-special-star">${icons.star(16)}</span><span>특별한 날로 표시하기<small>달력에서 눈에 띄게 보여요.</small></span><i aria-hidden="true"></i></button>
      ${form.error ? `<p class="form-error" role="alert">${esc(form.error)}</p>` : ""}
      <button type="submit" class="diary-save"${form.adding ? " disabled" : ""}>저장하기</button>
    </form>`;
  }

  function growDiaryText() {
    for (const box of document.querySelectorAll(".diary-write textarea")) {
      box.style.height = "auto";
      box.style.height = `${box.scrollHeight + 2}px`;
    }
  }

  function afterDiaryRender() {
    growDiaryText();
    const viewer = document.getElementById("diary-viewer");
    if (viewer) {
      viewer.showModal();
      const strip = viewer.querySelector(".diary-viewer-strip");
      strip.scrollLeft = strip.clientWidth * viewState.viewer.index;
    }
    document.getElementById("later-sheet")?.showModal();
    void loadDiaryPhotos();
  }

  async function loadDiaryPhotos() {
    const ids = [...new Set([...document.querySelectorAll("img[data-diary-photo]:not([src])")].map((img) => img.dataset.diaryPhoto))];
    const next = async () => {
      for (let id = ids.shift(); id; id = ids.shift()) {
        const urls = await diaryPhotoUrls(id).catch(() => null);
        for (const img of document.querySelectorAll(`img[data-diary-photo="${CSS.escape(id)}"]:not([src])`)) {
          if (urls) img.src = urls[img.dataset.size];
          else img.classList.add("missing");
        }
      }
    };
    await Promise.all([next(), next(), next()]);
  }

  function diaryPhotoUrls(id) {
    if (diaryUrls.has(id)) return diaryUrls.get(id);
    const loading = diaryLoads.get(id);
    // A photo that could not be fetched is tried again with a later sync.
    if (loading && (!loading.failedAt || Date.now() - loading.failedAt < 20000)) return loading.promise;
    const load = { failedAt: 0 };
    load.promise = (async () => {
      let file = await Diary.photos.file(id);
      if (!file && Sync && await Sync.fetchPhoto(id)) file = await Diary.photos.file(id);
      if (!file) throw new Error("사진을 아직 받지 못했어요.");
      const url = (bytes) => URL.createObjectURL(new Blob([bytes], { type: "image/jpeg" }));
      const urls = { full: url(file.full), thumb: url(file.thumb) };
      diaryUrls.set(id, urls);
      diaryLoads.delete(id);
      return urls;
    })();
    load.promise.catch(() => { load.failedAt = Date.now(); });
    diaryLoads.set(id, load);
    return load.promise;
  }

  function dropDiaryPhotos(ids) {
    for (const id of ids) {
      const urls = diaryUrls.get(id);
      if (urls) Object.values(urls).forEach((url) => URL.revokeObjectURL(url));
      diaryUrls.delete(id);
    }
    Diary.photos.remove(ids).then(scheduleSync, () => {});
  }

  async function addDiaryPhotos(files) {
    const form = viewState;
    const max = form.limit?.photos ?? Later.MAX_PHOTOS;
    const room = max - form.photos.length;
    const chosen = [...files].slice(0, room);
    if (!chosen.length) return;
    let notice = files.length > room ? `사진은 ${max}장까지라 앞의 ${room}장만 넣었어요.` : "";
    form.adding = true;
    render();
    for (const file of chosen) {
      try {
        const id = await Diary.photos.add(file);
        form.photos = form.photos.concat(id);
      } catch (error) {
        notice = error instanceof Error && error.message ? error.message : "사진을 넣지 못했어요.";
      }
    }
    form.adding = false;
    if (notice) showToast(notice);
    if (viewState !== form) {
      Diary.writeDraft(form.key, formFields(form));
      return;
    }
    keepDiaryDraft();
    render();
  }

  function moveDiaryDate(date) {
    const form = viewState;
    form.conflict = "";
    if (!RN.isValidISO(date) || date > RN.todayISO() || date === form.date) return render();
    const other = Diary.list().find((entry) => entry.date === date && entry.id !== form.entry?.id);
    const draft = !form.entry && Diary.readDrafts()[`new:${date}`];
    if (other || draft) {
      const href = `#/diary/write?date=${date}`;
      if (!form.entry && diaryEmpty(form)) return replaceHash(href);
      const name = `${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일`;
      form.conflict = { href, message: other ? `${name}에는 이미 쓴 일기가 있어요.` : `${name}에는 쓰다 만 일기가 있어요.` };
      return render();
    }
    form.date = date;
    if (!form.entry) {
      Diary.writeDraft(form.key, null);
      form.key = `new:${date}`;
      form.base = { ...form.base, date };
      currentKey = `#/diary/write?date=${date}`;
      history.replaceState(null, "", `${location.pathname}${location.search}${currentKey}`);
    }
    keepDiaryDraft();
    render();
  }

  function showDiaryDay(date) {
    Object.assign(calendarViews.diary, { selected: date, month: RN.monthKey(date), viewer: null });
    replaceHash("#/diary");
  }

  function saveDiary() {
    const form = viewState;
    if (form.adding) return;
    try {
      const { entry, removedPhotos } = Diary.saveEntry(diaryFields(form), form.entry?.id);
      Diary.writeDraft(form.key, null);
      dropDiaryPhotos(removedPhotos);
      scheduleSync();
      showDiaryDay(entry.date);
      showToast("일기를 저장했어요.");
    } catch (error) {
      form.error = error instanceof Error ? error.message : "일기를 저장하지 못했어요.";
      render();
    }
  }

  function closeDiaryMonths() {
    viewState.pickYear = null;
    render();
    document.getElementById("diary-month")?.focus({ preventScroll: true });
  }

  function diaryAction(action, target) {
    const form = viewState;
    const { id } = target.dataset;
    if (action === "diary-month-open") {
      form.pickYear = form.pickYear ? null : Number((form.month || state.today).slice(0, 4));
      return render();
    }
    if (action === "diary-month-year") {
      form.pickYear = Number(target.dataset.year);
      return render();
    }
    if (action === "diary-month-pick") {
      const { month } = target.dataset;
      const first = Diary.list().find((entry) => entry.date.startsWith(month));
      form.month = month;
      form.selected = month === RN.monthKey(state.today) ? state.today : first?.date ?? `${month}-01`;
    }
    if (action === "diary-month-pick" || action === "diary-month-close") return closeDiaryMonths();
    if (action === "diary-view") {
      form.viewer = { id, index: Number(target.dataset.index) };
      return render();
    }
    if (action === "diary-view-close") {
      form.viewer = null;
      return render();
    }
    if (action === "diary-mood") {
      if (form.moods.includes(id)) form.moods = form.moods.filter((mood) => mood !== id);
      else if (form.moods.length < Diary.MAX_MOODS) form.moods = form.moods.concat(id);
      else return showToast(`감정은 ${Diary.MAX_MOODS}개까지 골라요. 하나를 빼고 골라 주세요.`);
    } else if (action === "diary-special") {
      form.special = !form.special;
    } else if (action === "diary-photo-remove") {
      form.photos = form.photos.filter((photo) => photo !== id);
    } else if (action === "diary-discard") {
      Diary.writeDraft(form.key, null);
      dropDiaryPhotos(form.photos.filter((photo) => !form.base.photos.includes(photo)));
      viewState = freshView(parseRoute());
      return render();
    } else if (action === "diary-delete") {
      if (!confirm("이 일기를 삭제할까요? 사진도 함께 지워지고 되돌릴 수 없어요.")) return;
      const date = form.entry.date;
      const photos = Diary.deleteEntry(form.entry.id);
      Diary.writeDraft(form.key, null);
      dropDiaryPhotos([...new Set(photos.concat(form.photos))]);
      scheduleSync();
      showDiaryDay(date);
      return showToast("일기를 삭제했어요.");
    } else return;
    form.error = "";
    keepDiaryDraft();
    if (action === "diary-photo-remove" && !form.base.photos.includes(id)) dropDiaryPhotos([id]);
    render();
  }

  /* Later */

  function laterDate(time) {
    const date = RN.toISO(new Date(time));
    return `<time class="later-date" datetime="${date}">${date.slice(0, 4)}년 ${Number(date.slice(5, 7))}월 ${Number(date.slice(8))}일</time>`;
  }

  const laterHref = (item, page = "item", more = "") => `#/later/${page}?id=${encodeURIComponent(item.id)}${more}`;

  const laterLinks = (item) => item.links.map((link) => `<a class="later-link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">${icons.link(13)}<span>${esc(Later.linkName(link))}</span></a>`).join("");

  // One tread per step, filled once done. The ball stands where you are now.
  function laterStairs(item, big = false, climb = false) {
    const total = item.steps.length;
    const done = item.steps.filter((step) => step.done).length;
    // A short climb is drawn low, so one step does not look like an empty box.
    const [width, height, ball] = big ? [320, Math.min(66, 17 + total * 17), 7.5] : [46, Math.min(26, 8 + total * 6), 3];
    const tread = width / (total + 1);
    const rise = (height - ball * 2 - 2) / total;
    const top = (step) => +(height - rise * step).toFixed(2);
    const at = (step) => +(tread * step).toFixed(2);
    let line = `M0 ${height}H${at(1)}`;
    let fill = "";
    for (let step = 1; step <= total; step += 1) {
      line += `V${top(step)}H${at(step + 1)}`;
      if (step <= done) fill += `M${at(step)} ${height}V${top(step)}H${at(step + 1)}V${height}Z`;
    }
    return `<svg class="later-stairs${big ? " big" : ""}${climb ? " climb" : ""}" viewBox="0 0 ${width} ${height}" aria-hidden="true" style="--dx:${-at(1)}px;--dy:${rise.toFixed(2)}px"><path class="fill" d="${fill}"/><path d="${line}V${height}H0"/><circle cx="${at(done + 0.5)}" cy="${top(done) - ball - 1}" r="${ball}"/></svg>`;
  }

  const laterTodayKey = "review-notes.later-today.v1";

  // Which item today's step comes from. Kept on this device only, and only for the day.
  function laterTodayPick() {
    try {
      const saved = JSON.parse(localStorage.getItem(laterTodayKey));
      return saved?.date === RN.todayISO() ? saved : {};
    } catch {
      return {};
    }
  }

  function setLaterToday(id, rest = false) {
    try {
      localStorage.setItem(laterTodayKey, JSON.stringify({ date: RN.todayISO(), id, rest }));
    } catch { /* It is only a preference: the shortest step is shown instead. */ }
  }

  const laterFull = (item) => (item.steps?.length ?? 0) >= Later.MAX_STEPS;

  // Items with a step come first, then those waiting for their next one, then those without any.
  function laterToday(open) {
    const choices = Later.queue(open).concat(
      open.filter((item) => item.steps && Later.nextStep(item) < 0 && !laterFull(item)), open.filter((item) => !item.steps));
    const pick = laterTodayPick();
    const item = choices.find((row) => row.id === pick.id) ?? choices[0];
    return { item, choices, rest: Boolean(pick.rest && item?.steps && item.id === pick.id) };
  }

  // One line to write the next step right where you are. What is typed is kept in viewState.next.
  function laterNextForm(item, { id = "later-next", other = "" } = {}) {
    const draft = viewState.next?.id === item.id ? viewState.next : { text: "", minutes: 0 };
    return `<form class="later-next" data-form="later-next" data-id="${esc(item.id)}" novalidate>
      <input id="${id}" name="later-next" type="text" autocomplete="off" enterkeyhint="done" maxlength="${Later.MAX_STEP}" value="${esc(draft.text)}" placeholder="${item.steps ? "이어서 할 작은 일" : "예: 필요한 것 3개 적기"}" aria-label="${item.steps ? "다음 걸음" : "첫 걸음"}">
      <div class="later-next-minutes" role="group" aria-label="걸리는 시간">${Later.MINUTES.map((minutes) => `<button type="button" data-action="later-next-minutes" data-minutes="${minutes}" aria-pressed="${minutes === draft.minutes}">${minutes}분</button>`).join("")}</div>
      <div class="later-today-actions"><button type="submit" class="btn primary">적어 두기</button>${other}</div></form>`;
  }

  function laterNextDraft(form) {
    const id = form.dataset.id;
    if (viewState.next?.id !== id) viewState.next = { id, text: "", minutes: 0 };
    return viewState.next;
  }

  function saveLaterNext(form) {
    const input = form.querySelector("input");
    const draft = laterNextDraft(form);
    if (!input.value.trim()) return input.focus();
    try {
      Later.addStep(draft.id, input.value, draft.minutes);
    } catch (error) {
      return showToast(error instanceof Error ? error.message : "저장하지 못했어요.");
    }
    setLaterToday(draft.id);
    viewState.next = null;
    viewState.sheet = null;
    scheduleSync();
    render();
  }

  // One dark panel: whose step it is, the step itself, then what to press.
  function laterTodayCard({ item, choices, rest }) {
    const index = Later.nextStep(item);
    const step = item.steps?.[index];
    const id = esc(item.id);
    const panel = (title, body, minutes = 0) => `<section class="later-today"><h2>오늘의 한 걸음</h2><div class="later-panel">
      <div class="later-panel-top"><a class="later-today-from" href="${laterHref(item)}"><span>${esc(Later.title(item))}</span>${icons.right(16)}</a>${minutes ? `<span>${minutes}분</span>` : ""}</div>
      <strong>${esc(title)}</strong>${body}</div></section>`;
    const other = choices.length > 1 ? `<button type="button" id="later-other" class="btn" data-action="later-other" data-id="${id}">다른 걸로</button>` : "";
    if (!step) {
      return panel(item.steps ? "다음 걸음은 뭘까요?" : "첫 걸음부터 적어 볼까요?", `${item.steps ? `<p>지금까지 ${item.steps.length}걸음 올라왔어요.</p>` : ""}${laterNextForm(item, { other })}
        ${item.steps ? `<button type="button" class="later-quiet" data-action="later-finish" data-id="${id}">이 일은 끝났어요</button>` : ""}`);
    }
    if (rest) {
      return panel("오늘은 여기까지 왔어요", `<p>다음 걸음 · ${esc(step.text)}</p>${laterStairs(item, true)}
        <div class="later-today-actions"><button type="button" id="later-more" class="btn" data-action="later-more" data-id="${id}">한 걸음 더</button></div>`);
    }
    return panel(step.text, `${item.steps.length > 1 ? `<p>${item.steps.length}걸음 중 ${index + 1}번째</p>` : ""}${item.links.length ? `<div class="later-links">${laterLinks(item)}</div>` : ""}${laterStairs(item, true)}
      <div class="later-today-actions"><button type="button" id="later-step-done" class="btn primary" data-action="later-step" data-id="${id}" data-index="${index}">해냈어요</button>${other}</div>`, step.minutes);
  }

  // Opens after a step is done: what comes next, or whether the whole thing is finished.
  function laterSheet() {
    const item = viewState.sheet && Later.list().find((row) => row.id === viewState.sheet.id && !row.done);
    if (!item?.steps) return "";
    const { index } = viewState.sheet;
    const full = laterFull(item);
    const step = item.steps[Later.nextStep(item)];
    const id = esc(item.id);
    return `<dialog id="later-sheet" class="todo-sheet later-sheet" aria-labelledby="later-sheet-title"><div class="todo-sheet-body">
      ${item.steps[index]?.done ? `<button type="button" class="later-quiet later-undo" data-action="later-undo" data-id="${id}" data-index="${index}">잘못 눌렀어요</button>` : ""}${laterStairs(item, true, true)}
      ${step ? `<p>한 걸음 올라왔어요. 다음은</p><h3 id="later-sheet-title" tabindex="-1" autofocus>${esc(step.text)}</h3>
        <button type="button" class="btn primary block" data-action="later-go-on">이어서 하기</button><button type="button" class="btn ghost" data-action="later-rest" data-id="${id}">오늘은 여기까지</button>`
      : `<p>한 걸음 올라왔어요.</p><h3 id="later-sheet-title" tabindex="-1" autofocus>${full ? "마지막 걸음까지 왔어요" : "다음 걸음은 뭘까요?"}</h3>${full ? "" : laterNextForm(item, { id: "later-next-sheet" })}
        <button type="button" class="btn ${full ? "primary block" : "ghost"}" data-action="later-finish" data-id="${id}">이 일은 끝났어요</button>`}
    </div></dialog>`;
  }

  function closeLaterSheet() {
    viewState.sheet = null;
    render();
  }

  // The same dark panel as the front page, holding only what to do now.
  function laterNowPanel(item, step, index) {
    const total = item.steps?.length ?? 0;
    const full = laterFull(item);
    const title = step ? step.text : full ? "마지막 걸음까지 왔어요" : total ? "다음 걸음은 뭘까요?" : "첫 걸음부터 적어 볼까요?";
    const under = step ? (total > 1 ? `${total}걸음 중 ${index + 1}번째` : "") : total ? `지금까지 ${total}걸음 올라왔어요.` : "";
    const body = step ? `${laterStairs(item, true)}<div class="later-today-actions"><button type="button" id="later-step-done" class="btn primary" data-action="later-step" data-id="${esc(item.id)}" data-index="${index}">해냈어요</button></div>`
      : full ? laterStairs(item, true) : laterNextForm(item);
    return `<section class="later-panel" aria-label="지금 할 일"><div class="later-panel-top"><span>지금 할 일</span>${step?.minutes ? `<span>${step.minutes}분</span>` : ""}</div>
      <strong>${esc(title)}</strong>${under ? `<p>${under}</p>` : ""}${body}</section>`;
  }

  function laterItemPage() {
    const item = Later.list().find((row) => row.id === viewState.id);
    if (!item) return `<div class="diary">${emptyBox("적어 둔 일을 찾을 수 없어요", '<a class="btn" href="#/later">목록으로</a>')}</div>`;
    const name = Later.title(item);
    const next = Later.nextStep(item);
    const id = esc(item.id);
    const now = item.done ? null : item.steps?.[next];
    const rows = (done) => (item.steps ?? []).map((step, index) => step.done !== done || step === now ? "" : `<li><button type="button" id="later-step-check-${index}" class="later-step${done ? " done" : ""}" data-action="later-step" data-id="${id}" data-index="${index}" role="checkbox" aria-checked="${done}"><i>${done ? icons.check(12) : ""}</i><span>${esc(step.text)}</span>${step.minutes ? `<small>${step.minutes}분</small>` : ""}</button></li>`).join("");
    const section = (title, body) => body ? `<section><h2 class="later-heading">${title}</h2>${body}</section>` : "";
    const list = (items) => items ? `<ol class="later-steps">${items}</ol>` : "";
    const note = item.text ? item.note : item.note.split("\n").slice(1).join("\n");
    const photos = item.photos.map((photo, index) => `<button type="button" data-action="diary-view" data-id="${esc(item.id)}" data-index="${index}" aria-label="사진 ${index + 1} 크게 보기">${diaryImg(photo, "thumb")}</button>`).join("");
    return `<div class="later later-item-page">
      <header class="diary-write-head"><a class="icon-btn" href="#/later" aria-label="목록으로 돌아가기">${icons.left(22)}</a><a class="icon-btn" href="${laterHref(item, "write")}" aria-label="고치기">${icons.pencil(19)}</a></header>
      <div><h1>${esc(name)}</h1>${laterDate(item.createdAt)}</div>
      ${item.done ? "" : laterNowPanel(item, now, next)}
      ${section(item.done ? "남은 걸음" : "다음 걸음", list(rows(false)) + (now && !laterFull(item) ? `<div class="later-add">${laterNextForm(item)}</div>` : ""))}
      ${section("해낸 걸음", list(rows(true)))}
      ${section(note.trim() ? "메모" : "링크", (note.trim() ? `<p class="later-item-note">${linkify(note)}</p>` : "") + (item.links.length ? `<div class="later-links">${laterLinks(item)}</div>` : ""))}
      ${section("사진", photos && `<div class="later-item-photos">${photos}</div>`)}
      <button type="button" class="btn block later-end" data-action="later-finish" data-id="${id}">${item.done ? "다시 목록에 올리기" : "이 일은 끝났어요"}</button>
      ${diaryViewer([item])}${laterSheet()}</div>`;
  }

  function laterRow(item) {
    const name = Later.title(item);
    const note = item.text ? item.note : item.note.split("\n").slice(1).join(" ");
    const step = item.done ? null : item.steps?.[Later.nextStep(item)];
    const under = step ? step.text : item.steps && !item.done ? "걸음을 모두 올랐어요" : note;
    const photo = item.photos.length
      ? `<button type="button" class="later-photo" data-action="diary-view" data-id="${esc(item.id)}" data-index="0" aria-label="${esc(name)} 사진 ${item.photos.length}장 보기">${diaryImg(item.photos[0], "thumb")}${item.photos.length > 1 ? `<span>${item.photos.length}</span>` : ""}</button>` : "";
    return `<li class="later-item${item.done ? " done" : ""}">
      <button type="button" class="later-check" id="later-check-${esc(item.id)}" data-action="later-done" data-id="${esc(item.id)}" role="checkbox" aria-checked="${item.done}" aria-label="${esc(name)} ${item.done ? "다시 하기" : "해냈어요"}"><span>${item.done ? icons.check(13) : ""}</span></button>
      <div class="later-main"><a class="later-title" href="${laterHref(item)}"><strong>${esc(name)}</strong>${under.trim() ? `<span>${esc(under)}</span>` : ""}</a><div class="later-links">${laterDate(item.createdAt)}${laterLinks(item)}</div></div>${photo || item.steps ? `<div class="later-side">${photo}${item.steps ? laterStairs(item) : ""}</div>` : ""}
    </li>`;
  }

  function laterPage() {
    const items = Later.list();
    const open = items.filter((item) => !item.done);
    const done = items.filter((item) => item.done).sort((a, b) => b.updatedAt - a.updatedAt);
    const add = `<a href="#/later/write" class="quick-action" aria-label="새로 적기">${icons.plus(20)}</a>`;
    const today = laterToday(open);
    const rest = open.filter((item) => item.id !== today.item?.id);
    const rows = open.length ? `${today.item ? laterTodayCard(today) : ""}${rest.length ? `<section>${today.item ? '<h2 class="later-heading">적어 둔 일</h2>' : ""}<ul class="later-list">${rest.map(laterRow).join("")}</ul></section>` : ""}`
      : `<div class="diary-empty"><p>${done.length ? "적어 둔 일을 모두 해냈어요." : "해야 할 일, 해 보고 싶은 일을<br>생각났을 때 적어 두세요."}</p><a class="diary-pen" href="#/later/write">${icons.pencil(20)} 추가하기</a></div>`;
    const finished = done.length ? `<section><button type="button" id="later-finished" class="later-finished${viewState.showDone ? " open" : ""}" data-action="later-show-done" aria-expanded="${viewState.showDone}">해낸 일 ${done.length}개 ${icons.down(16)}</button>${viewState.showDone ? `<ul class="later-list">${done.map(laterRow).join("")}</ul>` : ""}</section>` : "";
    return `<div class="stack workspace-page workspace-home later">${pageHeader(TITLES.later, open.length ? `적어 둔 일 ${open.length}개` : "", add)}${rows}${finished}${diaryViewer(items)}${laterSheet()}</div>`;
  }

  const blankStep = () => ({ text: "", minutes: 0, done: false });

  function laterForm(route) {
    const id = route.params.get("id");
    const item = id ? Later.list().find((row) => row.id === id) : null;
    if (id && !item) return { missing: true };
    const key = `later:${item?.id ?? "new"}`;
    const base = { text: "", note: "", links: [], photos: [], steps: [], ...item };
    const draft = Diary.readDrafts()[key];
    const { text, note, links, photos, steps: saved } = { ...base, ...draft };
    const steps = saved.map((step) => ({ ...step }));
    if (!steps.length) steps.push(blankStep());
    return { later: true, key, item, base, text, note, links: links.length ? links.slice() : [""], photos, steps, restored: Boolean(draft), error: "", adding: false };
  }

  function laterWritePage() {
    if (viewState.missing) return `<div class="diary">${emptyBox("적어 둔 일을 찾을 수 없어요", '<a class="btn" href="#/later">목록으로</a>')}</div>`;
    const form = viewState;
    const links = form.links.map((link, index) => `<div class="later-link-field"><input id="later-link-${index}" type="text" inputmode="url" autocapitalize="off" autocomplete="off" spellcheck="false" maxlength="2000" value="${esc(link)}" placeholder="주소를 붙여 넣으세요" aria-label="링크 ${index + 1}">${link || form.links.length > 1 ? `<button type="button" class="icon-btn" data-action="later-link-remove" data-index="${index}" aria-label="링크 ${index + 1} 지우기">${icons.close(16)}</button>` : ""}</div>`).join("");
    const steps = form.steps.map((step, index) => `<li><div class="later-link-field later-step-field${step.done ? " done" : ""}"><input id="later-step-${index}" type="text" autocomplete="off" enterkeyhint="next" maxlength="${Later.MAX_STEP}" value="${esc(step.text)}" placeholder="${index ? "그다음 걸음" : "5분이면 끝나는 일부터"}" aria-label="걸음 ${index + 1}">
      <select id="later-minutes-${index}" aria-label="걸음 ${index + 1} 걸리는 시간"><option value="0">시간</option>${Later.MINUTES.map((minutes) => `<option value="${minutes}"${minutes === step.minutes ? " selected" : ""}>${minutes}분</option>`).join("")}</select>
      ${step.text || form.steps.length > 1 ? `<button type="button" class="icon-btn" data-action="later-step-remove" data-index="${index}" aria-label="걸음 ${index + 1} 지우기">${icons.close(16)}</button>` : ""}</div></li>`).join("");
    return `<form class="diary diary-write later-write" data-form="later" novalidate>
      <header class="diary-write-head"><a class="icon-btn" href="${form.item ? laterHref(form.item) : "#/later"}" aria-label="돌아가기">${icons.left(22)}</a>
        ${form.item ? `<button type="button" class="icon-btn danger-text" data-action="later-delete" aria-label="삭제">${icons.trash(19)}</button>` : ""}</header>
      ${form.restored ? '<p class="diary-note">쓰다 만 내용을 불러왔어요. <button type="button" data-action="diary-discard">지우고 처음부터</button></p>' : ""}
      <section><h2><label for="later-text">할 일</label> <small id="later-text-count">${diaryCount(form.text.length, Later.MAX_TEXT)}</small></h2>
        <textarea id="later-text" class="later-text" maxlength="${Later.MAX_TEXT}" rows="1" placeholder="해야 할 일이나 해 보고 싶은 일">${esc(form.text)}</textarea></section>
      <section><h2>걸음 <small>${form.steps.filter((step) => step.text.trim()).length} / ${Later.MAX_STEPS}</small></h2><p class="diary-hint">비워 두고 나중에 적어도 돼요.</p><ol class="later-link-fields later-step-fields">${steps}</ol>
        ${form.steps.length < Later.MAX_STEPS ? `<button type="button" class="later-link-add" data-action="later-step-add">${icons.plus(15)} 걸음 하나 더</button>` : ""}</section>
      <section><h2>링크 <small>${form.links.filter((link) => link.trim()).length} / ${Later.MAX_LINKS}</small></h2><div class="later-link-fields">${links}</div>
        ${form.links.length < Later.MAX_LINKS ? `<button type="button" class="later-link-add" data-action="later-link-add">${icons.plus(15)} 링크 하나 더</button>` : ""}</section>
      ${photoSection(form, "첫 번째 사진이 목록에 보여요.")}
      <section><h2><label for="later-note">메모</label> <small id="later-note-count">${diaryCount(form.note.length, Later.MAX_NOTE)}</small></h2>
        <textarea id="later-note" class="later-note" maxlength="${Later.MAX_NOTE}" rows="3" placeholder="왜 하고 싶은지, 필요한 것">${esc(form.note)}</textarea></section>
      ${form.error ? `<p class="form-error" role="alert">${esc(form.error)}</p>` : ""}
      <button type="submit" class="diary-save"${form.adding ? " disabled" : ""}>저장하기</button>
    </form>`;
  }

  function saveLater() {
    const form = viewState;
    if (form.adding) return;
    try {
      const { item, removedPhotos } = Later.saveItem(laterFields(form), form.item?.id);
      Diary.writeDraft(form.key, null);
      dropDiaryPhotos(removedPhotos);
      scheduleSync();
      replaceHash(form.item ? laterHref(item) : "#/later");
      showToast(form.item ? "고친 내용을 저장했어요." : "적어 두었어요.");
    } catch (error) {
      form.error = error instanceof Error ? error.message : "저장하지 못했어요.";
      render();
    }
  }

  function laterDoneToast(item) {
    if (!item) return;
    if (!item.done) return showToast("다시 목록에 올렸어요.");
    showToast("해낸 일로 옮겼어요.", () => {
      if (Later.list().find((row) => row.id === item.id)?.done) Later.toggleItem(item.id);
      scheduleSync();
      render();
    });
  }

  function laterAction(action, target) {
    const form = viewState;
    if (action === "later-done") {
      const item = Later.toggleItem(target.dataset.id);
      scheduleSync();
      render();
      return laterDoneToast(item);
    }
    if (action === "later-step") {
      const item = Later.toggleStep(target.dataset.id, Number(target.dataset.index));
      if (!item) return render();
      scheduleSync();
      const onPage = parseRoute().name === "later-item";
      const stepDone = item.steps[Number(target.dataset.index)].done;
      if (stepDone) setLaterToday(item.id);
      // Ticked in the item's own list, only the last step asks what comes next.
      if (stepDone && !item.done && (!onPage || target.id === "later-step-done" || Later.nextStep(item) < 0)) form.sheet = { id: item.id, index: Number(target.dataset.index) };
      return render();
    }
    if (action === "later-go-on") return closeLaterSheet();
    if (action === "later-rest" || action === "later-more") {
      setLaterToday(target.dataset.id, action === "later-rest");
      return closeLaterSheet();
    }
    if (action === "later-other") {
      const { choices } = laterToday(Later.list().filter((item) => !item.done));
      const at = choices.findIndex((item) => item.id === target.dataset.id);
      if (choices.length) setLaterToday(choices[(at + 1) % choices.length].id);
      return render();
    }
    if (action === "later-finish") {
      const item = Later.toggleItem(target.dataset.id);
      scheduleSync();
      form.sheet = null;
      if (parseRoute().name === "later") render();
      else replaceHash("#/later");
      return laterDoneToast(item);
    }
    if (action === "later-undo") {
      const { id, index } = target.dataset;
      if (Later.list().find((item) => item.id === id)?.steps?.[index]?.done) Later.toggleStep(id, Number(index));
      scheduleSync();
      return closeLaterSheet();
    }
    if (action === "later-next-minutes") {
      // Changed in place: drawing the page again would close the phone's keyboard.
      const draft = laterNextDraft(target.form);
      const minutes = Number(target.dataset.minutes);
      draft.minutes = draft.minutes === minutes ? 0 : minutes;
      target.parentElement.querySelectorAll("button").forEach((button) => button.setAttribute("aria-pressed", String(Number(button.dataset.minutes) === draft.minutes)));
      return;
    }
    if (action === "later-step-add") return addLaterStep();
    if (action === "later-step-remove") {
      form.steps = form.steps.filter((step, index) => index !== Number(target.dataset.index));
      if (!form.steps.length) form.steps = [blankStep()];
      form.error = "";
      keepDiaryDraft();
      return render();
    }
    if (action === "later-show-done") {
      form.showDone = !form.showDone;
      return render();
    }
    if (action === "later-delete") {
      if (!confirm("적어 둔 이 일을 삭제할까요? 사진도 함께 지워지고 되돌릴 수 없어요.")) return;
      const photos = Later.deleteItem(form.item.id);
      Diary.writeDraft(form.key, null);
      dropDiaryPhotos([...new Set(photos.concat(form.photos))]);
      scheduleSync();
      replaceHash("#/later");
      return showToast("삭제했어요.");
    }
    if (action === "later-link-add") {
      form.links = form.links.concat("");
      render();
      return document.getElementById(`later-link-${form.links.length - 1}`)?.focus();
    }
    if (action === "later-link-remove") {
      form.links = form.links.filter((link, index) => index !== Number(target.dataset.index));
      if (!form.links.length) form.links = [""];
      form.error = "";
      keepDiaryDraft();
      render();
    }
  }

  function addLaterStep() {
    if (viewState.steps.at(-1).text.trim() && viewState.steps.length < Later.MAX_STEPS) viewState.steps.push(blankStep());
    render();
    document.getElementById(`later-step-${viewState.steps.length - 1}`)?.focus();
  }

  function laterInput(el) {
    const [, kind, at] = el.id.match(/^later-(step|minutes)-(\d+)$/) ?? [];
    if (kind) {
      const step = viewState.steps[Number(at)];
      if (kind === "step") step.text = el.value;
      else step.minutes = Number(el.value);
      return keepDiaryDraft();
    }
    const index = el.id.startsWith("later-link-") ? Number(el.id.slice(11)) : -1;
    if (index >= 0) viewState.links[index] = el.value;
    else {
      const field = el.id.slice(6);
      viewState[field] = el.value;
      document.getElementById(`${el.id}-count`).textContent = diaryCount(el.value.length, el.maxLength);
      growDiaryText();
    }
    keepDiaryDraft();
  }

  function statsPage() {
    const today = state.today;
    const months = RN.monthlySavings(state.campaigns);
    const current = RN.monthKey(today);
    const year = today.slice(0, 4);
    const summary = RN.yearSummary(months, year);
    const chart = RN.recentMonths(months, current, 6);
    const max = Math.max(1, ...chart.map((item) => item.total));
    const list = Array.from(months.values()).sort((a, b) => b.key.localeCompare(a.key));
    const expanded = viewState.open ?? current;
    const missingAmount = state.campaigns.filter((campaign) => campaign.status !== "취소" && campaign.amount == null).length;
    const bars = chart.map((item) => {
      const pct = Math.round((item.total / max) * 100);
      const height = Math.max(pct, item.total ? 4 : 0);
      return `<button type="button" class="bar-col${item.key === current ? " current" : ""}${item.key === expanded ? " picked" : ""}" data-action="stat-month" data-key="${item.key}" aria-label="${esc(RN.monthLabel(item.key))} ${esc(RN.formatWon(item.total))}"><span class="bar-value">${esc(RN.formatManwon(item.total))}</span><span class="bar-track"><span class="bar" style="height:${height}%"></span></span><span class="bar-label">${Number(item.key.slice(5))}월</span></button>`;
    }).join("");
    const rows = list.length === 0
      ? '<p class="muted pad">아직 집계할 캠페인이 없어요.</p>'
      : `<div class="card month-list">${list.map((item) => {
        const isOpen = item.key === expanded;
        const items = item.campaigns.slice().sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)).map((campaign) => `<li><a href="#/c/${encodeURIComponent(campaign.id)}"><span class="mi-name">${esc(campaign.business_name)}<span class="muted small">${esc([campaign.platform, campaign.visit_date ? `방문 ${RN.formatShort(campaign.visit_date)}` : null].filter(Boolean).join(" · "))}</span></span>${statusBadge(campaign.status)}<span class="mi-amount${campaign.amount == null ? " muted" : ""}">${campaign.amount == null ? "금액 미입력" : esc(RN.formatWon(campaign.amount))}</span></a></li>`).join("");
        return `<div class="month-row${isOpen ? " open" : ""}"><button type="button" class="month-head" data-action="month-toggle" data-key="${item.key}" aria-expanded="${isOpen ? "true" : "false"}"><span class="month-name">${esc(RN.monthLabel(item.key))}${item.key === current ? '<span class="chip">이번 달</span>' : ""}</span><span class="month-total">${esc(RN.formatWon(item.total))}</span><span class="month-count">${item.campaigns.length}건</span>${icons.down(18)}</button>${isOpen ? `<ul class="month-items">${items}</ul>` : ""}</div>`;
      }).join("")}</div>`;
    return `<div class="stack">${pageHeader("절약 금액", "체험단으로 아낀 금액 (방문월 기준)")}<div class="summary-grid"><div class="summary savings"><span class="summary-label">${year}년 누적</span><strong class="summary-value">${numHtml(RN.formatWon(summary.total))}</strong><span class="summary-foot">캠페인 ${summary.count}건</span></div><div class="summary plain"><span class="summary-label">이번 달</span><strong class="summary-value">${numHtml(RN.formatWon(months.get(current)?.total ?? 0))}</strong><span class="summary-foot">캠페인 ${months.get(current)?.campaigns.length ?? 0}건</span></div></div><section class="card chart-card"><h2 class="section-title">최근 6개월</h2><div class="bar-chart" role="img" aria-label="최근 월별 절약 금액 막대그래프">${bars}</div></section><section class="section"><h2 class="section-title">월별 내역</h2>${rows}${missingAmount > 0 ? `<p class="muted small pad">제공 금액이 비어 있는 캠페인 ${missingAmount}건은 0원으로 계산돼요.</p>` : ""}</section></div>`;
  }

  function syncSettings() {
    if (!Sync || !window.ReviewNotesSyncConfig) return "";
    const busy = state.syncBusy ? "disabled" : "";
    const status = `<p class="muted small" id="sync-status" role="status">${esc(state.syncStatus)}</p>`;
    if (state.sync) {
      const code = viewState.showSyncCode
        ? `<label class="field"><span class="field-label">연결 코드</span><input id="sync-share" type="text" value="${esc(state.sync.code)}" aria-label="연결 코드" readonly></label>
           <p class="muted small">다른 기기에서 같은 앱의 설정을 열고 이 코드를 붙여넣으세요. 이 코드가 있으면 기록을 열 수 있어요.</p>`
        : "";
      return `<section class="card stack-sm"><h3 class="card-title">기기 동기화</h3>
        <p class="muted small">이 기기가 연결되어 있어요. 다른 기기에서도 같은 기록을 볼 수 있어요.</p>
        <div class="row wrap gap">
          <button type="button" class="btn primary small" data-action="sync-code">${viewState.showSyncCode ? "코드 복사" : "연결 코드 보기"}</button>
          <button type="button" class="btn small" data-action="sync-now" id="sync-now" ${busy}>지금 동기화</button>
          <button type="button" class="btn ghost small" data-action="sync-disconnect" id="sync-disconnect" ${busy}>이 기기 연결 해제</button>
        </div>${code}${status}</section>`;
    }
    return `<section class="card stack-sm"><h3 class="card-title">기기 동기화</h3>
      <p class="muted small">PC와 휴대폰에서 같은 기록을 보려면 기기를 한 번 연결하세요. 연결하면 이 브라우저의 기록이 암호화되어 저장되고, 기존 기록도 함께 가져와요.</p>
      <button type="button" class="btn primary" data-action="sync-create" ${busy}>이 기기에서 동기화 시작</button>
      <form class="stack-sm" data-form="sync-join">
        <label class="field"><span class="field-label">다른 기기의 연결 코드</span><input id="sync-join" autocapitalize="none" autocomplete="off" spellcheck="false" required value="${esc(viewState.syncCode)}" ${busy}></label>
        <button type="submit" class="btn" ${busy}>코드로 연결</button>
      </form>${status}</section>`;
  }

  function settingsPage() {
    const rows = viewState.list.map((name, index) => `<li><span>${esc(name)}</span><div class="row gap-sm"><button type="button" class="icon-btn sm" data-action="platform-move" data-index="${index}" data-delta="-1" ${index === 0 ? "disabled" : ""} aria-label="${esc(name)} 위로">↑</button><button type="button" class="icon-btn sm" data-action="platform-move" data-index="${index}" data-delta="1" ${index === viewState.list.length - 1 ? "disabled" : ""} aria-label="${esc(name)} 아래로">↓</button><button type="button" class="icon-btn sm danger-text" data-action="platform-remove" data-value="${esc(name)}" aria-label="${esc(name)} 삭제">${icons.trash(16)}</button></div></li>`).join("");
    return `<div class="stack">${pageHeader("설정", "", backButton())}${syncSettings()}<section class="card"><div class="card-title-row"><h3 class="card-title">체험단 목록</h3>${viewState.status ? `<span class="muted small">${esc(viewState.status)}</span>` : ""}</div><p class="muted small">입력 화면에 표시되고, 당첨 메시지에서 이 이름을 찾아 자동으로 선택해요.</p><ul class="platform-list">${rows}</ul><form class="row gap" data-form="platform"><input id="platform-name" value="${esc(viewState.name)}" placeholder="새 체험단 이름" maxlength="40"><button id="platform-add" type="submit" class="btn primary" ${!viewState.name.trim() || viewState.list.length >= 30 ? "disabled" : ""}>추가</button></form><button type="button" class="btn ghost small" data-action="platform-reset">기본값으로 되돌리기</button></section></div>`;
  }

  function infoRow(label, valueHtml) {
    return `<div class="info-row"><span class="info-label">${esc(label)}</span><span class="info-value">${valueHtml}</span></div>`;
  }

  function safeLink(href, label) {
    if (!RN.isSafeUrl(href)) return `<p class="muted small">${esc(label)}: 잘못된 링크</p>`;
    return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="link-row">${icons.link(18)}<span><strong>${esc(label)}</strong><span class="muted small ellipsis">${esc(href)}</span></span></a>`;
  }

  function detailPage(id) {
    const campaign = findCampaign(id);
    if (!campaign) {
      return `<div class="stack">${pageHeader("캠페인 상세", "", backButton())}${emptyBox("캠페인을 찾을 수 없어요", '<a href="#/list" class="btn">목록으로</a>')}</div>`;
    }
    const keywords = campaign.keywords.split(/[,\n]/).map((item) => item.trim()).filter(Boolean);
    const stepIndex = CAMPAIGN_STATUSES.indexOf(displayCampaignStatus(campaign.status));
    const visitOpen = RN.needsVisit(campaign.status);
    const reviewOpen = !RN.isReviewDone(campaign.status) && campaign.status !== "취소";
    const steps = CAMPAIGN_STATUSES.map((status, index) => `<li class="${index < stepIndex ? "past" : ""}${index === stepIndex ? " current" : ""}"><button type="button" data-action="flow-status" data-value="${esc(status)}" ${viewState.busy ? "disabled" : ""}><span class="step-dot">${index + 1}</span><span class="step-label">${esc(status)}</span></button></li>`).join("");
    const visitRange = RN.formatRange(campaign.visit_start, campaign.visit_end);
    const timeRange = RN.formatTimeRange(campaign.visit_time_start, campaign.visit_time_end);
    const phoneLink = campaign.phone && RN.isSafeUrl(campaign.phone)
      ? `<a class="contact-link" href="${esc(campaign.phone)}" target="_blank" rel="noopener noreferrer">${esc(campaign.phone)}</a>`
      : campaign.phone && telHref(campaign.phone)
        ? `<a class="contact-link" href="${esc(telHref(campaign.phone))}">${esc(campaign.phone)}</a>`
        : "";
    const timeNote = campaign.visit_time_note ? `<span class="time-note">${esc(campaign.visit_time_note)}</span>` : "";
    const timeValue = timeRange || campaign.visit_time_note
      ? `${timeRange ? esc(timeRange) : ""}${timeNote}`
      : '<span class="muted">미정</span>';
    const rows = [
      infoRow("체험단", campaign.platform ? esc(campaign.platform) : '<span class="muted">미정</span>'),
      infoRow("연락할 번호", phoneLink || '<span class="muted">미정</span>'),
      infoRow("방문 가능 기간", `${visitRange ? esc(visitRange) : '<span class="muted">미정</span>'}${visitOpen && !campaign.visit_date && campaign.visit_end ? ddayBadge(campaign.visit_end, state.today) : ""}`),
      infoRow("방문 가능 시간", timeValue),
      infoRow("방문 예약일", `${campaign.visit_date ? esc(RN.formatShort(campaign.visit_date)) : '<span class="muted">미정</span>'}${visitOpen && campaign.visit_date ? ddayBadge(campaign.visit_date, state.today) : ""}`),
      infoRow("리뷰 마감일", `${campaign.deadline ? esc(RN.formatShort(campaign.deadline)) : '<span class="muted">미정</span>'}${reviewOpen && campaign.deadline ? ddayBadge(campaign.deadline, state.today) : ""}`),
    ];
    if (campaign.won_date) rows.push(infoRow("당첨일", esc(RN.formatShort(campaign.won_date))));
    if (campaign.region) {
      rows.push(infoRow("주소/지역", `<span class="wrap-text">${esc(campaign.region)}</span><a class="icon-link" href="https://map.naver.com/p/search/${encodeURIComponent(campaign.region)}" target="_blank" rel="noopener noreferrer" aria-label="네이버 지도에서 보기">${icons.pin(16)} 지도</a>`));
    }
    const keywordBlock = keywords.length
      ? `<section class="card"><div class="card-title-row"><h3 class="card-title">필수 키워드</h3><button type="button" class="btn small ghost" data-action="copy-keywords">${viewState.copied ? "복사됨" : "복사"}</button></div><div class="chips wrap">${keywords.map((keyword) => `<span class="chip keyword">${esc(keyword)}</span>`).join("")}</div></section>`
      : "";
    const missionText = campaignMissionText(campaign);
    const mission = `<section class="card"><h3 class="card-title">미션</h3>${missionText ? `<div class="mission">${linkify(missionText)}</div>` : '<p class="muted">미정</p>'}</section>`;
    const guide = campaign.guide ? `<section class="card"><h3 class="card-title">가이드 메모</h3><p class="pre">${esc(campaign.guide)}</p></section>` : "";
    const links = (campaign.campaign_url || campaign.review_url)
      ? `<section class="card links">${campaign.campaign_url ? safeLink(campaign.campaign_url, "캠페인 페이지") : ""}${campaign.review_url ? safeLink(campaign.review_url, "작성한 리뷰") : ""}</section>`
      : "";
    return `<div class="stack">${pageHeader("캠페인 상세", "", `<div class="row gap-sm">${backButton()}<a href="#/c/${encodeURIComponent(campaign.id)}/edit" class="btn small">수정</a></div>`)}<section class="card hero"><div class="cc-meta">${statusBadge(campaign.status)}${campaignSource(campaign)}</div><h2 class="hero-name">${esc(campaign.business_name)}</h2>${campaign.offer ? `<p class="hero-offer">${esc(campaign.offer)}</p>` : ""}${campaign.amount != null ? `<p class="hero-amount">${esc(RN.formatWon(campaign.amount))} 상당</p>` : ""}${campaign.status !== "취소" ? `<div class="hero-toggle">${reviewToggle(campaign, false)}</div>` : ""}</section><section class="card"><h3 class="card-title">진행 상태</h3><ol class="stepper">${steps}</ol></section><section class="card info">${rows.join("")}</section>${keywordBlock}${mission}${guide}${links}<button type="button" class="btn ghost danger-text" data-action="delete-campaign" data-id="${esc(campaign.id)}">${icons.trash(16)} 삭제</button></div>`;
  }

  function showToast(message, undo) {
    clearTimeout(state.toastTimer);
    state.toast = { message, undo: undo || null };
    paintToast();
    state.toastTimer = setTimeout(() => {
      state.toast = null;
      paintToast();
    }, 4000);
  }

  function paintToast() {
    if (!state.toast) {
      toastRoot.innerHTML = "";
      return;
    }
    toastRoot.innerHTML = `<div class="toast" role="status"><span>${esc(state.toast.message)}</span>${state.toast.undo ? '<button type="button" data-action="undo-toast">되돌리기</button>' : ""}</div>`;
  }

  function setReviewDone(campaign, done) {
    const status = done ? "리뷰 작성 완료" : "방문 완료";
    const previous = campaign.status;
    try {
      replaceCampaign(RN.updateLocal(campaign.id, { status }));
      showToast(
        done ? `'${campaign.business_name}' 리뷰 완료!` : `'${campaign.business_name}' 리뷰 미작성으로 변경`,
        () => {
          replaceCampaign(RN.updateLocal(campaign.id, { status: previous }));
          render();
        },
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : "저장하지 못했습니다");
    }
    render();
  }

  function updateStatus(id, status) {
    viewState.busy = true;
    render();
    try {
      replaceCampaign(RN.updateLocal(id, { status }));
    } catch (error) {
      alert(error instanceof Error ? error.message : "저장하지 못했습니다");
    }
    viewState.busy = false;
    render();
  }

  function clearAuto(keys) {
    for (const key of keys) {
      viewState.auto.delete(key);
      viewState.beforeAutofill.delete(key);
    }
    document.querySelectorAll("[data-auto]").forEach((node) => {
      const names = node.getAttribute("data-auto").split(/\s+/);
      if (!names.some((name) => viewState.auto.has(name))) {
        node.classList.remove("auto");
        node.querySelectorAll(".auto-tag").forEach((tag) => tag.remove());
      }
    });
  }

  function onField(el) {
    if (!viewState.form) return;
    const key = el.dataset.field;
    if (key === "amount") {
      const digits = el.value.replace(/[^\d]/g, "").slice(0, 10);
      viewState.amountText = digits ? Number(digits).toLocaleString("ko-KR") : "";
      el.value = viewState.amountText;
      clearAuto(["amount"]);
      return;
    }
    const value = el.type === "date" || el.type === "time" ? (el.value || null) : el.value;
    viewState.form[key] = value;
    if (key === "visit_start" || key === "visit_end") clearAuto(["visit_start", "visit_end"]);
    else if (key === "visit_time_start" || key === "visit_time_end") clearAuto(["visit_time_start", "visit_time_end"]);
    else clearAuto([key]);
    if (key === "mission") {
      let preview = el.parentElement && el.parentElement.querySelector(".mission.preview");
      const mission = campaignMissionText(viewState.form);
      if (mission.trim()) {
        if (!preview && el.parentElement) {
          el.insertAdjacentHTML("afterend", '<div class="mission preview"></div>');
          preview = el.parentElement.querySelector(".mission.preview");
        }
        if (preview) preview.innerHTML = linkify(mission);
      } else if (preview) {
        preview.remove();
      }
    }
  }

  function addCampaignPhotos(files) {
    const photos = viewState.photos;
    const keys = new Set(photos.map(({ key }) => key));
    let overLimit = false;
    let unsupported = false;
    for (const file of files) {
      const key = `${file.name}/${file.size}/${file.lastModified}`;
      if (keys.has(key)) continue;
      const isImage = file.type ? file.type.startsWith("image/") : /\.(?:png|jpe?g|heic|heif|webp|avif|gif|bmp|tiff?)$/i.test(file.name);
      if (!isImage || file.type === "image/svg+xml" || !file.size) {
        unsupported = true;
        continue;
      }
      if (photos.length >= MAX_CAMPAIGN_PHOTOS) {
        overLimit = true;
        continue;
      }
      keys.add(key);
      photos.push({ key, name: file.name, url: URL.createObjectURL(file) });
    }
    viewState.photoNotice = [
      overLimit ? `사진은 최대 ${MAX_CAMPAIGN_PHOTOS}장까지 추가할 수 있어요.` : "",
      unsupported ? "읽을 수 있는 사진 파일을 선택해 주세요." : "",
    ].filter(Boolean).join(" ");
    render();
  }

  async function applyParse(text) {
    if (viewState.parsing || (!text.trim() && !viewState.photos.length)) return;
    const draft = viewState;
    const controller = new AbortController();
    draft.parseController = controller;
    draft.parsing = true;
    draft.photoNotice = "";
    draft.parseNote = draft.photos.length ? "사진 인식을 준비하고 있어요..." : "메시지와 안의 링크를 읽고 있어요...";
    draft.parseLoginUrl = null;
    render();

    const linked = RN.loadLinkedPages(text).catch(() => ({ pages: [], failed: [], loginRequired: [] }));
    let screenshots = [];
    if (draft.photos.length) {
      try {
        const read = await ImageReader.read(draft.photos, (index) => {
          if (viewState !== draft) return;
          draft.parseNote = `사진을 읽고 있어요 (${index}/${draft.photos.length}장)...`;
          const status = document.getElementById("campaign-parse-status");
          if (status) status.textContent = draft.parseNote;
        }, controller.signal);
        screenshots = read.screenshots;
        draft.photoNotice = [
          read.unreadable ? `${read.unreadable}장의 글자를 읽지 못했어요. 글자가 선명한 사진으로 다시 시도해 주세요.` : "",
          read.fallbackRead ? `사진 ${read.fallbackRead}장은 기본 인식으로 일정, 주소, 연락처만 확인했어요. 업체명과 미션을 읽으려면 작성하기를 다시 눌러 주세요.` : "",
        ].filter(Boolean).join(" ");
      } catch {
        draft.photoNotice = "사진을 읽지 못했어요. 연결을 확인하거나 PNG 또는 JPG 사진으로 다시 시도해 주세요.";
      }
    }
    const { pages, failed, loginRequired } = await linked;
    if (viewState !== draft || controller.signal.aborted) return;
    draft.parseController = null;
    const parsed = RN.parseWinMessage(text, { today: state.today, platforms: state.platforms, pages, screenshots });
    if (screenshots.some((photo) => photo.method === "paddle") && !parsed.fields.business_name && !draft.photoNotice) {
      draft.photoNotice = "업체명을 확실히 읽지 못했어요. 업체명이 선명하게 나온 캡처를 추가하거나 직접 확인해 주세요.";
    }
    if (loginRequired.length && (!parsed.fields.offer || !parsed.fields.visit_end || !parsed.fields.deadline)) {
      viewState.parseLoginUrl = loginRequired[0];
    }
    for (const key of ["business_name", "mission"]) {
      if (Object.hasOwn(parsed.fields, key)) {
        if (!draft.beforeAutofill.has(key)) {
          draft.beforeAutofill.set(key, draft.form[key]);
        }
      } else if (draft.beforeAutofill.has(key)) {
        draft.form[key] = draft.beforeAutofill.get(key);
        draft.beforeAutofill.delete(key);
        draft.auto.delete(key);
      }
    }
    viewState.parsing = false;
    if (parsed.filled.length === 0) {
      viewState.parseNote = "인식된 항목이 없어요. 입력한 글과 사진을 확인해 주세요.";
      render();
      return;
    }
    viewState.form = Object.assign({}, viewState.form, parsed.fields);
    if (parsed.fields.amount !== undefined) {
      viewState.amountText = parsed.fields.amount != null ? parsed.fields.amount.toLocaleString("ko-KR") : "";
    }
    viewState.auto = new Set(parsed.filled);
    const names = parsed.filled.map((key) => FIELD_LABEL[key]).filter(Boolean);
    const missed = failed.length ? ` 이 링크는 읽지 못했습니다: ${failed.join(", ")}.` : "";
    const koreanRead = screenshots.filter((photo) => photo.method === "paddle").length;
    const photoStatus = koreanRead ? `한국어 사진 인식 ${koreanRead}/${draft.photos.length}장 · ` : "";
    viewState.parseNote = `${photoStatus}${names.length}개 항목을 채웠어요: ${names.join(", ")}.${missed} 아래에서 확인 후 저장하세요.`;
    render();
  }

  function submitCampaign(event) {
    event.preventDefault();
    if (viewState.parsing || viewState.saving) return;
    if (!viewState.form.business_name.trim()) {
      viewState.error = "업체명을 입력해 주세요";
      render();
      return;
    }
    const digits = viewState.amountText.replace(/[^\d]/g, "");
    const input = Object.assign({}, viewState.form, { amount: digits ? Number(digits) : null });
    viewState.saving = true;
    viewState.error = null;
    try {
      if (viewState.mode === "edit") {
        const id = viewState.id;
        const changes = Object.fromEntries(RN.CAMPAIGN_FIELDS
          .filter((key) => input[key] !== viewState.original[key])
          .map((key) => [key, input[key]]));
        if (Object.keys(changes).length) {
          replaceCampaign(RN.updateLocal(id, changes));
          state.platforms = RN.loadLocal().platforms;
        }
        replaceHash(`#/c/${encodeURIComponent(id)}`);
      } else {
        const campaign = RN.createLocal(input);
        state.platforms = RN.loadLocal().platforms;
        scheduleSync();
        state.campaigns = [campaign].concat(state.campaigns.filter((item) => item.id !== campaign.id));
        replaceHash(`#/c/${encodeURIComponent(campaign.id)}`);
      }
    } catch (error) {
      viewState.saving = false;
      viewState.error = error instanceof Error ? error.message : "저장하지 못했습니다";
      render();
    }
  }

  function savePlatforms(next) {
    try {
      state.platforms = RN.savePlatformsLocal(next);
      scheduleSync();
      viewState.list = state.platforms.slice();
      viewState.status = "저장했어요";
    } catch (error) {
      viewState.list = state.platforms.slice();
      viewState.status = error instanceof Error ? error.message : "저장하지 못했습니다";
    }
    render();
    clearTimeout(state.statusTimer);
    const token = currentKey;
    state.statusTimer = setTimeout(() => {
      if (currentKey === token && viewState) {
        viewState.status = null;
        render();
      }
    }, 1500);
  }

  function resetTodoEditor() {
    viewState.todoCategoryId = null;
    viewState.todoDraft = "";
    viewState.todoSheet = null;
    viewState.todoCategory = false;
    viewState.todoCategoryName = "";
    viewState.todoError = "";
  }

  function focusTodoRow(id) {
    if (todoKeyboard) {
      (document.getElementById(`todo-row-${id}`) || document.getElementById("todo-category-add"))?.focus({ preventScroll: true });
    }
  }

  function closeTodoSheet() {
    const id = viewState.todoSheet?.id;
    viewState.todoSheet = null;
    viewState.todoError = "";
    render();
    if (id) focusTodoRow(id);
  }

  function clearTodoTarget(drag) {
    drag.target?.removeAttribute("data-drop-side");
    drag.group?.removeAttribute("data-drop-group");
    drag.target = null;
    drag.group = null;
  }

  function clearTodoDrag() {
    if (!todoDrag) return;
    const drag = todoDrag;
    todoDrag = null;
    cancelAnimationFrame(drag.frame);
    drag.row.removeAttribute("data-dragging");
    clearTodoTarget(drag);
    if (drag.handle.hasPointerCapture(drag.pointerId)) drag.handle.releasePointerCapture(drag.pointerId);
  }

  function updateTodoDrag(event) {
    const drag = todoDrag;
    if (drag?.pointerId !== event.pointerId) return;
    if (!drag.started) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < 5) return;
      drag.started = true;
      drag.row.setAttribute("data-dragging", "");
      drag.frame = requestAnimationFrame(scrollTodoDrag);
    }
    drag.x = event.clientX;
    drag.y = event.clientY;
    findTodoTarget(drag);
  }

  // Other categories can be off screen, so keep scrolling while the task is held near an edge.
  function scrollTodoDrag(now) {
    const drag = todoDrag;
    if (!drag) return;
    const elapsed = Math.min(32, now - (drag.frameTime ?? now));
    drag.frameTime = now;
    const edge = 90;
    const speed = drag.y < edge ? drag.y - edge : Math.max(0, drag.y - (window.innerHeight - edge));
    if (speed) {
      const before = window.scrollY;
      window.scrollBy({ top: Math.max(-0.8, Math.min(0.8, speed / 80)) * elapsed, behavior: "instant" });
      if (window.scrollY !== before) findTodoTarget(drag);
    }
    drag.frame = requestAnimationFrame(scrollTodoDrag);
  }

  function findTodoTarget(drag) {
    const { row } = drag;
    clearTodoTarget(drag);
    const over = document.elementFromPoint(drag.x, drag.y);
    const group = over?.closest(".todo-group");
    if (!group) return;
    const target = over.closest("[data-todo-id]");
    const moving = group !== row.closest(".todo-group");
    if (target && target !== row && target.classList.contains("done") === row.classList.contains("done")) {
      const bounds = target.getBoundingClientRect();
      drag.target = target;
      drag.after = drag.y > bounds.top + bounds.height / 2;
      target.setAttribute("data-drop-side", drag.after ? "after" : "before");
    }
    if (moving) {
      drag.group = group;
      group.setAttribute("data-drop-group", "");
    }
  }

  function todoCategoryName(categoryId) {
    return Todo.categories(Todo.read()).find((category) => category.id === categoryId)?.name ?? "";
  }

  function placeTodoRow(row, group, target, after) {
    const id = row.dataset.todoId;
    try {
      const moved = group
        ? Todo.moveTask(id, group.dataset.categoryId, target?.dataset.todoId, after)
        : Todo.reorderTask(id, target.dataset.todoId, after);
      if (!moved) return;
      scheduleSync();
      render();
      if (todoKeyboard) document.getElementById(`todo-grip-${id}`)?.focus({ preventScroll: !group });
      if (group) showToast(`'${todoCategoryName(group.dataset.categoryId)}' 카테고리로 옮겼어요.`);
      else if (todoKeyboard) showToast("할 일 순서를 바꿨어요.");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "할 일을 옮기지 못했어요.");
    }
  }

  document.addEventListener("pointerdown", (event) => {
    todoKeyboard = false;
    if (!event.isPrimary || event.button !== 0 || todoDrag) return;
    const handle = event.target.closest(".todo-grip");
    if (!handle) return;
    const row = handle.closest("[data-todo-id]");
    todoDrag = { handle, row, pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    handle.setPointerCapture(event.pointerId);
    event.preventDefault();
  });
  document.addEventListener("pointermove", updateTodoDrag);
  document.addEventListener("pointerup", (event) => {
    if (todoDrag?.pointerId !== event.pointerId) return;
    updateTodoDrag(event);
    const { row, group, target, after } = todoDrag;
    clearTodoDrag();
    if (group || target) placeTodoRow(row, group, target, after);
  });
  for (const type of ["pointercancel", "lostpointercapture"]) {
    document.addEventListener(type, (event) => {
      if (todoDrag?.pointerId === event.pointerId) clearTodoDrag();
    });
  }
  document.addEventListener("keydown", (event) => {
    todoKeyboard = true;
    if (event.key === "Escape" && parseRoute().name === "diary" && viewState.pickYear) return closeDiaryMonths();
    if (todoDrag && event.key === "Escape") {
      event.preventDefault();
      clearTodoDrag();
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    const handle = event.target.closest(".todo-grip");
    if (!handle) return;
    event.preventDefault();
    const row = handle.closest("[data-todo-id]");
    const down = event.key === "ArrowDown";
    const target = down ? row.nextElementSibling : row.previousElementSibling;
    if (target) {
      placeTodoRow(row, null, target, down);
      return;
    }
    const category = row.closest(".todo-group");
    const group = down ? category.nextElementSibling : category.previousElementSibling;
    if (!group?.matches(".todo-group")) return;
    const done = row.classList.contains("done");
    const first = [...group.querySelectorAll("[data-todo-id]")].find((item) => item.classList.contains("done") === done);
    placeTodoRow(row, group, down ? first : null, false);
  });

  function rescheduleTodo(id, workDate) {
    Todo.saveTask({ workDate }, id);
    resetTodoEditor();
    showToast(`${RN.formatShort(workDate)}로 옮겼어요.`);
  }

  function todoAction(action, id, categoryId) {
    if (action === "todo-close") return closeTodoSheet();
    if (action === "todo-reorder") return;
    let restoreRow = false;
    try {
      if (action === "todo-cancel") {
        resetTodoEditor();
      } else if (action === "todo-add" || action === "todo-category") {
        const alreadyOpen = action === "todo-add" ? viewState.todoCategoryId === id : viewState.todoCategory;
        resetTodoEditor();
        if (!alreadyOpen) {
          if (action === "todo-add") {
            viewState.todoCategoryId = id;
            const draft = viewState.dismissedTodoDraft;
            if (draft?.categoryId === id && draft.date === viewState.selected) {
              viewState.todoDraft = draft.title;
              viewState.dismissedTodoDraft = null;
            }
          } else viewState.todoCategory = true;
        }
      } else {
        const task = Todo.read().tasks.find((item) => item.id === id && !item.deleted);
        if (!task) return;
        if (action === "todo-menu") {
          resetTodoEditor();
          viewState.todoSheet = { id, mode: "menu" };
        } else if (action === "todo-edit") {
          viewState.todoError = "";
          viewState.todoSheet = { id, mode: "edit", draft: { ...task } };
        } else if (action === "todo-move") {
          viewState.todoError = "";
          viewState.todoSheet = { id, mode: "move", draft: { workDate: task.workDate } };
        } else if (action === "todo-category-choose") {
          viewState.todoError = "";
          viewState.todoSheet = { id, mode: "category" };
        } else if (action === "todo-category-move") {
          const moved = Todo.moveTask(id, categoryId);
          resetTodoEditor();
          if (moved) {
            scheduleSync();
            showToast(`'${todoCategoryName(categoryId)}' 카테고리로 옮겼어요.`);
          }
          restoreRow = true;
        } else if (action === "todo-tomorrow") {
          const tomorrow = RN.parseISO(RN.todayISO());
          tomorrow.setDate(tomorrow.getDate() + 1);
          rescheduleTodo(id, RN.toISO(tomorrow));
          scheduleSync();
          restoreRow = true;
        } else if (action === "todo-toggle") {
          Todo.saveTask({ done: !task.done }, id);
          scheduleSync();
        } else if (action === "todo-delete") {
          Todo.deleteTask(id);
          resetTodoEditor();
          scheduleSync();
          restoreRow = true;
        }
      }
      render();
      const focus = action === "todo-add" && viewState.todoCategoryId ? "todo-title"
        : action === "todo-category" && viewState.todoCategory ? "todo-category" : "";
      if (focus) document.getElementById(focus)?.focus();
      if (restoreRow) focusTodoRow(id);
    } catch (error) {
      viewState.todoError = error instanceof Error ? error.message : "할 일을 변경하지 못했어요.";
      render();
    }
  }

  function submitTodo(form) {
    const fields = Object.fromEntries(new FormData(form));
    let focus = false;
    let restoredId;
    try {
      if (form.dataset.form === "todo-create") {
        const task = Todo.saveTask({ title: fields.title, categoryId: viewState.todoCategoryId, workDate: viewState.selected || state.today });
        resetTodoEditor();
        restoredId = task.id;
      } else if (form.dataset.form === "todo-edit") {
        if (viewState.todoSheet?.mode !== "edit") return;
        const task = Todo.saveTask(fields, viewState.todoSheet.id);
        resetTodoEditor();
        viewState.selected = task.workDate;
        viewState.month = RN.monthKey(task.workDate);
        restoredId = task.id;
      } else if (form.dataset.form === "todo-move") {
        if (viewState.todoSheet?.mode !== "move") return;
        const id = viewState.todoSheet.id;
        rescheduleTodo(id, fields.workDate);
        restoredId = id;
      } else {
        const category = Todo.addCategory(fields.name);
        resetTodoEditor();
        if (parseRoute().name === "todo") {
          viewState.todoCategoryId = category.id;
          focus = true;
        }
      }
      viewState.todoError = "";
      scheduleSync();
    } catch (error) {
      viewState.todoError = error instanceof Error ? error.message : "저장하지 못했어요.";
    }
    render();
    if (focus) document.getElementById("todo-title")?.focus();
    if (restoredId) focusTodoRow(restoredId);
  }

  function updateTodoDraft(input) {
    if (input.id === "todo-title") viewState.todoDraft = input.value;
    if (input.id === "todo-category") viewState.todoCategoryName = input.value;
    if (input.dataset.todoField && viewState.todoSheet?.draft) viewState.todoSheet.draft[input.dataset.todoField] = input.value;
  }

  function shiftMonth(delta) {
    resetTodoEditor();
    const current = viewState.month || RN.monthKey(state.today);
    const next = RN.addMonths(current, delta);
    viewState.month = next;
    viewState.selected = next === RN.monthKey(state.today) ? state.today : `${next}-01`;
    render();
  }

  document.addEventListener("click", (event) => {
    if (event.target.id === "todo-sheet") return closeTodoSheet();
    if (event.target.id === "later-sheet") return closeLaterSheet();
    const target = event.target.closest("[data-action]");
    if (!target) {
      if (parseRoute().name === "todo" && viewState.todoCategoryId &&
          !event.target.closest(".todo-create, a, button, input, select, textarea, label, summary")) {
        if (viewState.todoDraft) {
          viewState.dismissedTodoDraft = {
            categoryId: viewState.todoCategoryId, date: viewState.selected, title: viewState.todoDraft,
          };
        }
        resetTodoEditor();
        render();
      }
      return;
    }
    const action = target.dataset.action;
    if (action === "backup-export") {
      downloadBackup().catch(() => showBackupStatus("백업을 만들지 못했어요. 다시 시도해 주세요."));
      return;
    }
    if (Diary && action.startsWith("diary-")) {
      diaryAction(action, target);
      return;
    }
    if (Later && action.startsWith("later-")) {
      laterAction(action, target);
      return;
    }
    if (Todo && action.startsWith("todo-")) {
      todoAction(action, target.dataset.id, target.dataset.category);
      return;
    }
    if (action === "reload") {
      currentKey = null;
      boot();
      render();
      return;
    }
    if (action === "sync-create") {
      void connectDevice("");
      return;
    }
    if (action === "sync-now") {
      void runSync();
      return;
    }
    if (action === "sync-code") {
      if (!viewState.showSyncCode) {
        viewState.showSyncCode = true;
        render();
        return;
      }
      const input = document.getElementById("sync-share");
      void Promise.resolve().then(() => navigator.clipboard.writeText(input.value))
        .then(() => showToast("연결 코드를 복사했어요."))
        .catch(() => {
          input.focus();
          input.select();
        });
      return;
    }
    if (action === "sync-disconnect") {
      if (!state.syncBusy && confirm("이 기기만 연결을 해제할까요? 이 기기에 저장된 기록은 남아요.")) {
        try {
          Sync.disconnect();
          refreshSyncedData();
          state.syncStatus = "";
          viewState.showSyncCode = false;
          render();
        } catch (error) {
          showToast(error.message);
        }
      }
      return;
    }
    if (action === "back") {
      if (history.length > 1) history.back();
      else replaceHash("#/blog");
      return;
    }
    if (action === "undo-toast") {
      const undo = state.toast && state.toast.undo;
      state.toast = null;
      clearTimeout(state.toastTimer);
      paintToast();
      Promise.resolve(undo && undo()).catch(() => {
        boot();
        currentKey = null;
        render();
      });
      return;
    }
    if (action === "review") {
      event.preventDefault();
      const campaign = findCampaign(target.dataset.id);
      if (campaign) setReviewDone(campaign, !RN.isReviewDone(campaign.status));
      return;
    }
    if (action === "parse") {
      applyParse(viewState.message);
      return;
    }
    if (action === "add-campaign-photos") {
      document.getElementById("campaign-photo-input")?.click();
      return;
    }
    if (action === "remove-campaign-photo") {
      const [photo] = viewState.photos.splice(Number(target.dataset.index), 1);
      if (photo) URL.revokeObjectURL(photo.url);
      viewState.photoNotice = "";
      render();
      return;
    }
    if (action === "set-platform" || action === "set-category" || action === "set-status") {
      const key = action === "set-platform" ? "platform" : action === "set-category" ? "category" : "status";
      const value = target.dataset.value;
      if (key === "status") viewState.form[key] = value;
      else viewState.form[key] = viewState.form[key] === value ? "" : value;
      clearAuto([key]);
      render();
      return;
    }
    if (action === "list-status") {
      viewState.status = target.dataset.value;
      render();
      return;
    }
    if (action === "cal-prev") return shiftMonth(-1);
    if (action === "cal-next") return shiftMonth(1);
    if (action === "cal-day") {
      if (viewState.selected !== target.dataset.date) resetTodoEditor();
      viewState.selected = target.dataset.date;
      render();
      return;
    }
    if (action === "stat-month") {
      viewState.open = target.dataset.key;
      render();
      return;
    }
    if (action === "month-toggle") {
      const key = target.dataset.key;
      const expanded = viewState.open ?? RN.monthKey(state.today);
      viewState.open = expanded === key ? "" : key;
      render();
      return;
    }
    if (action === "platform-move") {
      const index = Number(target.dataset.index);
      const delta = Number(target.dataset.delta);
      const next = viewState.list.slice();
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item);
      savePlatforms(next);
      return;
    }
    if (action === "platform-remove") {
      savePlatforms(viewState.list.filter((name) => name !== target.dataset.value));
      return;
    }
    if (action === "platform-reset") {
      savePlatforms(RN.DEFAULT_PLATFORMS.slice());
      return;
    }
    if (action === "flow-status") {
      const campaign = findCampaign(parseRoute().id);
      if (campaign) updateStatus(campaign.id, target.dataset.value);
      return;
    }
    if (action === "copy-keywords") {
      const campaign = findCampaign(parseRoute().id);
      if (!campaign) return;
      const text = campaign.keywords.split(/[,\n]/).map((item) => item.trim()).filter(Boolean).join(", ");
      navigator.clipboard.writeText(text).then(() => {
        viewState.copied = true;
        render();
        const token = currentKey;
        setTimeout(() => {
          if (currentKey === token) {
            viewState.copied = false;
            render();
          }
        }, 1500);
      }).catch(() => {});
      return;
    }
    if (action === "delete-campaign") {
      const campaign = findCampaign(target.dataset.id);
      if (!campaign) return;
      if (!confirm(`'${campaign.business_name}' 캠페인을 삭제할까요?`)) return;
      try {
        RN.removeLocal(campaign.id);
        scheduleSync();
        state.campaigns = state.campaigns.filter((item) => item.id !== campaign.id);
        replaceHash("#/list");
      } catch (error) {
        alert(error instanceof Error ? error.message : "삭제하지 못했습니다");
      }
    }
  });

  // Enter in a step moves on to the next one instead of saving the whole form.
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || event.isComposing || !viewState.later || !/^later-step-\d+$/.test(event.target.id)) return;
    event.preventDefault();
    addLaterStep();
  });

  document.addEventListener("cancel", (event) => {
    if (event.target.id === "diary-viewer") {
      event.preventDefault();
      viewState.viewer = null;
      render();
      return;
    }
    if (event.target.id === "later-sheet") {
      event.preventDefault();
      closeLaterSheet();
      return;
    }
    if (event.target.id !== "todo-sheet") return;
    event.preventDefault();
    closeTodoSheet();
  }, true);

  document.addEventListener("input", (event) => {
    const el = event.target;
    if (!(el instanceof HTMLElement)) return;
    updateTodoDraft(el);
    if (el.id === "diary-text") {
      viewState.text = el.value;
      document.getElementById("diary-count").textContent = diaryCount(el.value.length, el.maxLength);
      growDiaryText();
      keepDiaryDraft();
      return;
    }
    if (el.name === "later-next") {
      laterNextDraft(el.form).text = el.value;
      return;
    }
    if (viewState.later && el.id.startsWith("later-")) {
      laterInput(el);
      return;
    }
    if (el.id === "paste-box") {
      viewState.message = el.value;
      const button = document.getElementById("parse-btn");
      if (button) button.disabled = viewState.parsing || (!el.value.trim() && !viewState.photos.length);
      return;
    }
    if (el.id === "search-q") {
      viewState.query = el.value;
      render();
      return;
    }
    if (el.id === "sync-join") {
      viewState.syncCode = el.value;
      return;
    }
    if (el.id === "platform-name") {
      viewState.name = el.value;
      const button = document.getElementById("platform-add");
      if (button) button.disabled = !el.value.trim() || viewState.list.length >= 30;
      return;
    }
    if (el.dataset.field) onField(el);
  });

  document.addEventListener("change", (event) => {
    const el = event.target;
    if (!(el instanceof HTMLElement)) return;
    if (el.id === "backup-file") {
      if (el.files[0]) void restoreBackup(el.files[0]);
      return;
    }
    if (el.id === "diary-photo-input") {
      void addDiaryPhotos(el.files);
      return;
    }
    if (el.id === "diary-date") {
      moveDiaryDate(el.value);
      return;
    }
    if (el.id === "campaign-photo-input" && !viewState.parsing) {
      addCampaignPhotos(el.files);
      return;
    }
    updateTodoDraft(el);
    if (el.id === "filter-platform") {
      viewState.platform = el.value;
      render();
      return;
    }
    if (el.id === "filter-sort") {
      viewState.sort = el.value;
      render();
      return;
    }
    if (el.dataset.field) onField(el);
  });

  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement)) return;
    const route = parseRoute();
    if (Todo && form.dataset.form?.startsWith("todo-") &&
      (route.name === "todo" || (route.name === "todo-settings" && form.dataset.form === "todo-category"))) {
      event.preventDefault();
      submitTodo(form);
      return;
    }
    if (form.dataset.form === "diary") {
      event.preventDefault();
      saveDiary();
      return;
    }
    if (form.dataset.form === "later-next") {
      event.preventDefault();
      saveLaterNext(form);
      return;
    }
    if (form.dataset.form === "later") {
      event.preventDefault();
      saveLater();
      return;
    }
    if (form.dataset.form === "sync-join") {
      event.preventDefault();
      const code = viewState.syncCode.trim();
      if (code) void connectDevice(code);
      return;
    }
    if (form.dataset.form === "campaign") {
      submitCampaign(event);
      return;
    }
    if (form.dataset.form === "platform") {
      event.preventDefault();
      const name = viewState.name.trim();
      if (!name || viewState.list.includes(name) || viewState.list.length >= 30) return;
      viewState.name = "";
      savePlatforms(viewState.list.concat(name));
    }
  });

  function paintSyncStatus() {
    const status = document.getElementById("sync-status");
    if (status && status.textContent !== state.syncStatus) status.textContent = state.syncStatus;
    for (const id of ["sync-now", "sync-disconnect"]) {
      const button = document.getElementById(id);
      if (button) button.disabled = state.syncBusy;
    }
  }

  function refreshSyncedData({ todo = false, diary = false, later = false } = {}) {
    const next = RN.loadLocal();
    const connectionChanged = state.sync?.code !== next.sync?.code;
    const dataChanged = JSON.stringify(state.campaigns) !== JSON.stringify(next.campaigns)
      || JSON.stringify(state.platforms) !== JSON.stringify(next.platforms);
    state.campaigns = next.campaigns;
    state.platforms = next.platforms;
    state.sync = next.sync || null;
    const route = parseRoute();
    if (route.name === "settings") {
      viewState.list = state.platforms.slice();
      if (connectionChanged) viewState.showSyncCode = false;
    }
    if (dataChanged && route.name === "edit" && viewState.missing && findCampaign(route.id)) {
      viewState = freshView(route);
      render();
    } else if ((dataChanged || connectionChanged || (todo && (route.name === "todo" || route.name === "todo-settings")) || (diary && route.name === "diary") || (later && (route.name === "later" || route.name === "later-item") && document.activeElement?.name !== "later-next"))
      && route.name !== "edit" && route.name !== "new" && route.name !== "diary-write" && route.name !== "later-write") {
      render();
    }
  }

  function scheduleSync() {
    if (!Sync || !state.sync) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(runSync, 250);
  }

  async function runSync() {
    if (!Sync || !state.sync) return;
    if (state.syncBusy) {
      syncPending = true;
      return;
    }
    state.syncBusy = true;
    paintSyncStatus();
    try {
      const results = await Promise.allSettled([Sync.sync(), Sync.syncTodos?.(), Sync.syncDiary?.(), Sync.syncLater?.()]);
      state.syncStatus = results.every(({ status }) => status === "fulfilled")
        ? "동기화 완료" : "동기화 대기 중. 연결이 되면 다시 시도해요.";
      const left = results[2].status === "fulfilled" ? Sync.photosLeft?.() : 0;
      if (left) {
        state.syncStatus = `사진을 올리는 중이에요. ${left.toLocaleString("ko-KR")}장 남았어요.`;
        syncPending = true;
      }
      refreshSyncedData({ todo: results[1].value, diary: results[2].value, later: results[3].value });
      if (Diary && /^(diary|later)/.test(parseRoute().name)) void loadDiaryPhotos();
    } catch {
      state.syncStatus = "동기화 대기 중. 연결이 되면 다시 시도해요.";
    } finally {
      state.syncBusy = false;
      paintSyncStatus();
      if (syncPending) {
        syncPending = false;
        scheduleSync();
      }
    }
  }

  async function connectDevice(code) {
    if (!Sync || state.syncBusy || state.sync) return;
    state.syncBusy = true;
    state.syncStatus = "연결 중…";
    render();
    try {
      await Sync.connect(code);
      state.syncStatus = "동기화 완료";
      refreshSyncedData();
      if (parseRoute().name === "settings") {
        viewState.syncCode = "";
        viewState.showSyncCode = !code;
      }
      scheduleSync();
    } catch (error) {
      state.syncStatus = error.name === "AbortError" ? "연결 시간이 초과됐어요. 다시 시도해 주세요." : error.message;
    } finally {
      state.syncBusy = false;
      if (parseRoute().name === "settings") render();
    }
  }

  window.addEventListener("hashchange", () => render());
  if (Sync) {
    window.addEventListener("online", scheduleSync);
    window.addEventListener("pageshow", scheduleSync);
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden) scheduleSync();
    });
    window.addEventListener("storage", (event) => {
      const todo = event.key === Todo?.storageKey;
      const diary = event.key === Diary?.storageKey;
      const later = event.key === Later?.storageKey;
      if (event.key !== Sync.storageKey && !todo && !diary && !later) return;
      refreshSyncedData({ todo, diary, later });
      scheduleSync();
    });
    setInterval(() => {
      if (!document.hidden) void runSync();
    }, Sync.pollMilliseconds);
  }
  if (Todo && !Sync) {
    window.addEventListener("storage", (event) => {
      const { name } = parseRoute();
      if (event.key === Todo.storageKey && (name === "todo" || name === "todo-settings")) render();
    });
  }
  boot();
  render();
  scheduleSync();
  if (Diary) Diary.photos.clean().catch(() => {});
})();
