import { useEffect, useMemo, useRef, useState } from "react";
import Markdown from "markdown-to-jsx";
import { BookOpen, Bookmark, Check, ChevronDown, CircleHelp, FileText, Layers3, LoaderCircle, Search, Shuffle, X } from "lucide-react";
import getKnowledgeCategories from "../../services/getKnowledgeCategories";
import getKnowledgeItem from "../../services/getKnowledgeItem";
import getKnowledgeItems from "../../services/getKnowledgeItems";

const PAGE_SIZE = 12;
const tabs = [
  { id: "interview", label: "QA Interview", description: "Питання та сценарії для Middle—Senior", icon: CircleHelp },
  { id: "architecture", label: "Architecture & Networking", description: "Як компоненти системи взаємодіють між собою", icon: Layers3 },
  { id: "tools", label: "Tools & Technologies", description: "Принцип роботи інструментів і QA-перевірки", icon: BookOpen },
];
const savedKey = "conduit.qa-knowledge.bookmarks";
const viewedKey = "conduit.qa-knowledge.viewed";
const readList = (key) => { try { return JSON.parse(localStorage.getItem(key) || "[]"); } catch { return []; } };

function QuestionCard({ item, detail, expanded, detailLoading, detailError, onToggle, viewed, bookmarked, onBookmark, cardRef, randomlySelected }) {
  return <article ref={cardRef} className={`hub-card hub-question${randomlySelected ? " is-random-choice" : ""}`}>
    <div className="hub-card__meta"><span>{item.category}</span><span className="hub-level">{item.difficulty === "strong-junior" ? "Strong Junior" : "Middle"}</span>{viewed && <span className="hub-viewed"><Check size={12} /> Переглянуто</span>}</div>
    <h3>{item.question || item.title}</h3>
    <div className="hub-card__actions">
      <button className="hub-text-button" type="button" aria-expanded={expanded} aria-busy={detailLoading} onClick={onToggle}>{expanded ? "Сховати відповідь" : "Показати відповідь"}<ChevronDown size={15} className={expanded ? "is-rotated" : ""} /></button>
      <button className={`hub-icon-button ${bookmarked ? "is-saved" : ""}`} type="button" aria-label={bookmarked ? "Видалити закладку" : "Зберегти закладку"} aria-pressed={bookmarked} onClick={() => onBookmark(item.slug)}><Bookmark size={16} /></button>
    </div>
    <div className={`hub-answer ${expanded ? "is-expanded" : ""}`} aria-hidden={!expanded} aria-busy={detailLoading}>
      <div className="hub-answer__inner">{detailLoading ? <span role="status">Завантажуємо відповідь…</span> : detailError ? <span role="alert">Не вдалося завантажити відповідь. Закрийте й відкрийте її знову, щоб повторити запит.</span> : detail ? <Markdown options={{ disableParsingRawHTML: true }}>{detail.answer || detail.body || "Для цього матеріалу відповіді поки немає."}</Markdown> : null}</div>
    </div>
  </article>;
}

function ArticleDetail({ item, bookmarked, onBookmark, onNavigate }) {
  const articleSources = item.sourceRecords?.length ? item.sourceRecords : item.sources;
  const headings = (item.body.match(/^## .+$/gm) || []).map((line, index) => ({ id: `article-section-${index + 1}`, title: line.slice(3) }));
  let headingIndex = 0;
  const markdownOptions = { disableParsingRawHTML: true, overrides: { h2: { component: ({ children, ...props }) => { headingIndex += 1; return <h2 id={`article-section-${headingIndex}`} {...props}>{children}</h2>; } } } };
  const relationLabels = { prerequisite: "Попередні знання", related: "Пов’язана тема", alternative: "Альтернатива", implements: "Реалізує концепцію", depends_on: "Залежить від" };
  return <article className="hub-detail" key={item.slug}>
    <div className="hub-detail__meta"><span>{item.category} · {String((item.orderIndex ?? 0) + 1).padStart(2, "0")}</span><span>{item.estimatedReadingTime || "—"} хв читання</span><button className={`hub-icon-button ${bookmarked ? "is-saved" : ""}`} type="button" aria-label={bookmarked ? "Видалити закладку" : "Зберегти закладку"} aria-pressed={bookmarked} onClick={() => onBookmark(item.slug)}><Bookmark size={17} /></button></div>
    <h2>{item.title}</h2><p className="hub-detail__summary">{item.summary}</p>
    {!!headings.length && <nav className="hub-article-toc" aria-label="Зміст статті"><strong>Зміст</strong>{headings.map((heading) => <a key={heading.id} href={`#${heading.id}`}>{heading.title}</a>)}</nav>}
    <div className="hub-prose"><Markdown options={markdownOptions}>{item.body}</Markdown></div>
    {!!item.outgoingRelations?.length && <section className="hub-related"><h3>Пов’язані матеріали</h3>{item.outgoingRelations.map(({ relationType, targetArticle }) => targetArticle && <button key={`${relationType}-${targetArticle.slug}`} type="button" onClick={() => onNavigate(targetArticle.slug)}><small>{relationLabels[relationType] || "Пов’язана тема"} · {targetArticle.category}</small><strong>{targetArticle.title}</strong></button>)}</section>}
    {!!articleSources?.length && <section className="hub-sources"><h3>Джерела</h3>{articleSources.map((source) => <a key={source.url} href={source.url} target="_blank" rel="noreferrer"><span>{source.title}</span><small>{source.type} · {source.description}</small></a>)}</section>}
    {!item.sources?.length && !articleSources?.length && item.sourceUrl && <section className="hub-sources"><h3>Джерело</h3><a href={item.sourceUrl} target="_blank" rel="noreferrer">{item.sourceName}</a></section>}
  </article>;
}

function QaKnowledgeSidebar() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [activeTab, setActiveTab] = useState("interview");
  const [activeSlug, setActiveSlug] = useState(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [category, setCategory] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [categories, setCategories] = useState([]);
  const [total, setTotal] = useState(0);
  const [expanded, setExpanded] = useState({});
  const [details, setDetails] = useState({});
  const [detailLoading, setDetailLoading] = useState({});
  const [detailErrors, setDetailErrors] = useState({});
  const [bookmarks, setBookmarks] = useState(() => readList(savedKey));
  const [viewed, setViewed] = useState(() => readList(viewedKey));
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [randomLoading, setRandomLoading] = useState(false);
  const [error, setError] = useState(false);
  const [randomPick, setRandomPick] = useState(null);
  const [randomAnnouncement, setRandomAnnouncement] = useState("");
  const [retryKey, setRetryKey] = useState(0);
  const triggerRef = useRef(null);
  const closeRef = useRef(null);
  const dialogRef = useRef(null);
  const questionRefs = useRef(new Map());
  const randomPickCounter = useRef(0);
  const requestId = useRef(0);
  const skipListKey = useRef(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => setDebouncedQuery(query), 250);
    return () => window.clearTimeout(timeout);
  }, [query]);

  const listKey = `${activeTab}|${debouncedQuery.trim()}|${category}|${difficulty}`;
  useEffect(() => {
    if (!open || query.trim() !== debouncedQuery.trim()) return undefined;
    if (skipListKey.current === listKey) { skipListKey.current = null; return undefined; }
    const currentRequest = ++requestId.current;
    let mounted = true;
    const searchTerm = debouncedQuery.trim();
    const params = {
      ...(searchTerm ? {} : { section: activeTab }),
      ...(searchTerm ? { search: searchTerm } : {}),
      ...(category ? { category } : {}),
      ...(difficulty ? { difficulty } : {}),
      limit: PAGE_SIZE,
      offset: 0,
    };
    setLoading(true);
    setLoadingMore(false);
    setError(false);
    setItems([]);
    setTotal(0);
    getKnowledgeItems(params).then((result) => {
      if (!mounted || currentRequest !== requestId.current) return;
      setItems(result.items || []);
      setTotal(result.total || 0);
    }).catch(() => {
      if (mounted && currentRequest === requestId.current) setError(true);
    }).finally(() => {
      if (mounted && currentRequest === requestId.current) setLoading(false);
    });
    getKnowledgeCategories(searchTerm ? undefined : activeTab).then((values) => {
      if (mounted && currentRequest === requestId.current) setCategories(values);
    }).catch(() => {
      if (mounted && currentRequest === requestId.current) setCategories([]);
    });
    return () => { mounted = false; };
  }, [open, activeTab, query, debouncedQuery, category, difficulty, retryKey, listKey]);

  useEffect(() => {
    if (!open) return undefined;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    const onKeyDown = (event) => {
      if (event.key === "Escape") { event.stopPropagation(); closeHub(); triggerRef.current?.focus(); }
      if (event.key !== "Tab" || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')];
      if (!focusable.length) return;
      const first = focusable[0]; const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => { document.body.style.overflow = previousOverflow; document.removeEventListener("keydown", onKeyDown); };
  }, [open]);

  function closeHub() {
    setOpen(false); setActiveTab("interview"); setActiveSlug(null); setQuery(""); setDebouncedQuery("");
    setCategory(""); setDifficulty(""); setExpanded({});
  }

  const currentTab = tabs.find((tab) => tab.id === activeTab);
  const activeArticle = activeSlug ? details[activeSlug] : null;
  const isSearching = Boolean(debouncedQuery.trim());
  const hasMore = items.length < total;

  function markViewed(slug) {
    setViewed((previous) => {
      if (previous.includes(slug)) return previous;
      const next = [slug, ...previous].slice(0, 200); localStorage.setItem(viewedKey, JSON.stringify(next)); return next;
    });
  }
  function toggleBookmark(slug) {
    setBookmarks((previous) => {
      const next = previous.includes(slug) ? previous.filter((value) => value !== slug) : [...previous, slug];
      localStorage.setItem(savedKey, JSON.stringify(next)); return next;
    });
  }
  function fetchDetail(slug) {
    if (details[slug] || detailLoading[slug]) return;
    setDetailErrors((previous) => ({ ...previous, [slug]: false }));
    setDetailLoading((previous) => ({ ...previous, [slug]: true }));
    getKnowledgeItem(slug).then((item) => setDetails((previous) => ({ ...previous, [slug]: item })))
      .catch(() => setDetailErrors((previous) => ({ ...previous, [slug]: true })))
      .finally(() => setDetailLoading((previous) => ({ ...previous, [slug]: false })));
  }
  function toggleQuestion(item) {
    const willExpand = !expanded[item.slug];
    setExpanded((previous) => ({ ...previous, [item.slug]: willExpand }));
    if (willExpand) { markViewed(item.slug); fetchDetail(item.slug); }
  }
  function openArticle(item) {
    setActiveSlug(item.slug); markViewed(item.slug); fetchDetail(item.slug);
  }
  function openSearchResult(item) {
    setLoading(true);
    setActiveTab(item.section); setCategory(""); setDifficulty(""); setQuery(""); setDebouncedQuery("");
    openArticle(item);
  }
  function changeTab(id) {
    setLoading(true);
    setActiveTab(id); setCategory(""); setDifficulty(""); setQuery(""); setDebouncedQuery(""); setActiveSlug(null); setExpanded({});
  }
  async function loadMore() {
    if (loadingMore || loading || !hasMore) return;
    const currentRequest = requestId.current;
    const searchTerm = debouncedQuery.trim();
    setLoadingMore(true);
    try {
      const result = await getKnowledgeItems({
        ...(searchTerm ? { search: searchTerm } : { section: activeTab }),
        ...(category ? { category } : {}), ...(difficulty ? { difficulty } : {}),
        limit: PAGE_SIZE, offset: items.length,
      });
      if (currentRequest === requestId.current) setItems((previous) => [...previous, ...(result.items || [])]);
    } catch {
      if (currentRequest === requestId.current) setError(true);
    } finally {
      if (currentRequest === requestId.current) setLoadingMore(false);
    }
  }
  async function pickRandom() {
    if (randomLoading || loading) return;
    setRandomLoading(true); setRandomAnnouncement("");
    try {
      const { item } = await getKnowledgeItems({ section: "interview", kind: "question", random: "true" });
      if (!item) { setRandomAnnouncement("Питань для випадкового вибору поки немає."); return; }
      const nextKey = "interview|||";
      if (nextKey !== listKey) skipListKey.current = nextKey;
      setActiveTab("interview"); setCategory(""); setDifficulty(""); setQuery(""); setDebouncedQuery("");
      setItems([item]); setTotal(1); setDetails((previous) => ({ ...previous, [item.slug]: item }));
      setExpanded({ [item.slug]: true }); markViewed(item.slug);
      setRandomPick({ slug: item.slug, id: ++randomPickCounter.current });
      setRandomAnnouncement(`Випадкове питання: ${item.question || item.title}`);
    } catch {
      setRandomAnnouncement("Не вдалося завантажити питання. Спробуйте ще раз.");
    } finally { setRandomLoading(false); }
  }
  function registerQuestionCard(slug) {
    return (node) => {
      if (node) questionRefs.current.set(slug, node);
      else questionRefs.current.delete(slug);
    };
  }

  useEffect(() => {
    if (!randomPick) return;
    const questionCard = questionRefs.current.get(randomPick.slug);
    if (!questionCard) return;
    const reduceMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
    questionCard.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "center" });
  }, [randomPick, items]);

  const questionCard = (item) => <QuestionCard key={item.slug} item={item} detail={details[item.slug]} expanded={Boolean(expanded[item.slug])} detailLoading={Boolean(detailLoading[item.slug])} detailError={Boolean(detailErrors[item.slug])} cardRef={registerQuestionCard(item.slug)} randomlySelected={randomPick?.slug === item.slug} viewed={viewed.includes(item.slug)} bookmarked={bookmarks.includes(item.slug)} onBookmark={toggleBookmark} onToggle={() => toggleQuestion(item)} />;
  const loadMoreButton = hasMore && !loading ? <button className="hub-load-more" type="button" onClick={loadMore} disabled={loadingMore}>{loadingMore ? <><LoaderCircle size={15} className="hub-spinner" /> Завантажуємо…</> : `Показати ще ${Math.min(PAGE_SIZE, total - items.length)}`}</button> : null;

  return <>
    <button ref={triggerRef} className="qa-knowledge__handle" type="button" aria-haspopup="dialog" aria-expanded={open} onClick={() => { setLoading(true); setOpen(true); }}><span className="qa-knowledge__handle-icon"><BookOpen size={19} /></span><span className="qa-knowledge__handle-label">QA Knowledge Hub</span></button>
    {open && <div className="hub-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { closeHub(); triggerRef.current?.focus(); } }}>
      <section ref={dialogRef} className="hub-dialog" role="dialog" aria-modal="true" aria-labelledby="hub-title" aria-describedby="hub-description">
        <header className="hub-header"><div><span className="hub-eyebrow">CONDUIT · ENGINEERING</span><h1 id="hub-title">QA Knowledge Hub</h1><p id="hub-description">Технічна база для роботи, співбесід і системного мислення QA</p></div><button ref={closeRef} className="hub-close" type="button" aria-label="Закрити Knowledge Hub" onClick={() => { closeHub(); triggerRef.current?.focus(); }}><X size={19} /></button></header>
        <div className="hub-tabs" role="tablist" aria-label="Розділи бази знань">{tabs.map(({ id, label, icon: Icon }) => <button key={id} type="button" role="tab" id={`hub-tab-${id}`} aria-controls="hub-panel" aria-selected={activeTab === id} tabIndex={activeTab === id ? 0 : -1} className={activeTab === id ? "is-active" : ""} onClick={() => changeTab(id)} onKeyDown={(event) => { if (["ArrowLeft", "ArrowRight"].includes(event.key)) { event.preventDefault(); const direction = event.key === "ArrowRight" ? 1 : -1; const index = tabs.findIndex((tab) => tab.id === activeTab); const next = tabs[(index + direction + tabs.length) % tabs.length]; changeTab(next.id); document.getElementById(`hub-tab-${next.id}`)?.focus(); } }}><Icon size={16} /><span>{label}</span></button>)}</div>
        <div className="hub-toolbar"><label className="hub-search"><Search size={17} aria-hidden="true" /><span className="sr-only">Пошук по базі знань</span><input value={query} onChange={(event) => { setLoading(true); setQuery(event.target.value); setActiveSlug(null); }} placeholder="Шукати питання, тему або технологію…" /></label>
          <label className="hub-filter"><span className="sr-only">Фільтр категорії</span><select value={category} onChange={(event) => { setLoading(true); setCategory(event.target.value); setActiveSlug(null); }}><option value="">Усі категорії</option>{categories.map((value) => <option key={value}>{value}</option>)}</select></label>
          {activeTab === "interview" && <label className="hub-filter"><span className="sr-only">Фільтр складності</span><select value={difficulty} onChange={(event) => { setLoading(true); setDifficulty(event.target.value); setActiveSlug(null); }}><option value="">Усі рівні</option><option value="strong-junior">Strong Junior</option><option value="middle">Middle</option></select></label>}
          {activeTab === "interview" && <><button className="hub-random" type="button" onClick={pickRandom} disabled={randomLoading || loading}><Shuffle size={15} /><span>{randomLoading ? "Шукаємо питання…" : "Випадкове питання"}</span></button>{randomAnnouncement && <span className="hub-random-status" role="status">{randomAnnouncement}</span>}</>}
        </div>
        <main id="hub-panel" className="hub-content" role="tabpanel" aria-labelledby={`hub-tab-${activeTab}`}>
          <div className="hub-content__intro"><div><h2>{currentTab?.label}</h2><p>{currentTab?.description}</p></div><span className="hub-count">{loading ? "Завантаження…" : `${total} матеріалів`}</span></div>
          {loading ? <div className="hub-state" role="status"><LoaderCircle className="hub-spinner" size={22} />Завантажуємо матеріали за запитом…</div>
            : error ? <div className="hub-state hub-state--error"><h3>Не вдалося завантажити матеріали</h3><p>Перевірте з’єднання та спробуйте ще раз.</p><button type="button" onClick={() => { setError(false); setLoading(true); setRetryKey((key) => key + 1); }}>Спробувати знову</button></div>
              : !items.length ? <div className="hub-state"><Search size={23} /><h3>Нічого не знайдено</h3><p>Змініть пошуковий запит або фільтри.</p></div>
                : isSearching ? <div className="hub-search-results">{items.map((item) => item.kind === "question" ? questionCard(item) : <button key={item.slug} className="hub-search-result" type="button" onClick={() => openSearchResult(item)}><span>{item.section === "architecture" ? "Architecture & Networking" : "Tools & Technologies"} · {item.category}</span><strong>{item.title}</strong><small>{item.summary}</small></button>)}{loadMoreButton}</div>
                  : activeTab === "interview" ? <div className="hub-question-list">{items.map(questionCard)}{loadMoreButton}</div>
                    : <div className="hub-library"><nav className="hub-library__nav" aria-label={`${currentTab?.label} articles`}>{items.map((item, index) => <button key={item.slug} type="button" className={`hub-library__item ${activeSlug === item.slug ? "is-active" : ""}`} onClick={() => openArticle(item)}><span>{String(index + 1).padStart(2, "0")} · {item.category}</span><strong>{item.title}</strong><small>{item.summary}</small><em>{item.difficulty === "middle" ? "Middle+" : item.difficulty} · {item.estimatedReadingTime || "—"} хв</em><FileText size={15} /></button>)}{loadMoreButton}</nav>{activeArticle ? <ArticleDetail item={activeArticle} bookmarked={bookmarks.includes(activeArticle.slug)} onBookmark={toggleBookmark} onNavigate={(slug) => openArticle({ slug })} /> : detailLoading[activeSlug] ? <div className="hub-state" role="status"><LoaderCircle className="hub-spinner" size={22} />Завантажуємо матеріал…</div> : detailErrors[activeSlug] ? <div className="hub-state hub-state--error"><p>Не вдалося завантажити цей матеріал.</p><button type="button" onClick={() => fetchDetail(activeSlug)}>Спробувати ще раз</button></div> : <div className="hub-state"><BookOpen size={23} /><h3>Оберіть матеріал</h3><p>Виберіть тему зі списку, щоб відкрити повний текст і джерела.</p></div>}</div>}
        </main>
        <footer className="hub-footer"><span><Bookmark size={14} /> {bookmarks.length} закладок</span><span>{viewed.length} переглянутих матеріалів</span><span>Показано {items.length} із {total}</span></footer>
      </section>
    </div>}
  </>;
}

export default QaKnowledgeSidebar;
