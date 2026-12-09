import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import getKnowledgeCategories from "../../../../frontend/src/services/getKnowledgeCategories";
import getKnowledgeItem from "../../../../frontend/src/services/getKnowledgeItem";
import getKnowledgeItems from "../../../../frontend/src/services/getKnowledgeItems";
import QaKnowledgeSidebar from "../../../../frontend/src/components/QaKnowledgeSidebar/QaKnowledgeSidebar";

vi.mock("../../../../frontend/src/services/getKnowledgeItems", () => ({ default: vi.fn() }));
vi.mock("../../../../frontend/src/services/getKnowledgeItem", () => ({ default: vi.fn() }));
vi.mock("../../../../frontend/src/services/getKnowledgeCategories", () => ({ default: vi.fn() }));

const items = [
  { slug: "interview-http-1", kind: "question", section: "interview", category: "HTTP / HTTPS", title: "Помилка шлюзу 502", question: "Як локалізувати помилку 502, отриману від шлюзу?", answer: "Перевірте DNS, з'єднання, TLS та доступність upstream-компонента.", body: "", difficulty: "middle", orderIndex: 0, sources: [] },
  { slug: "architecture-dns-1", kind: "article", section: "architecture", category: "Networking", title: "DNS resolution", summary: "How names resolve to addresses.", body: "## Resolution\nA resolver queries DNS records.", orderIndex: 0, sourceRecords: [{ title: "RFC 1034", url: "https://www.rfc-editor.org/rfc/rfc1034.html", type: "standard", description: "DNS concepts" }] },
  { slug: "tools-redis-1", kind: "article", section: "tools", category: "Caching", title: "Redis cache", summary: "Cache invalidation and TTL.", body: "## QA perspective\nTest expiry and stale data.", orderIndex: 0, sourceRecords: [{ title: "Redis Docs", url: "https://redis.io/docs/", type: "official", description: "Redis reference" }] },
];

const detailFor = (slug, collection = items) => collection.find((item) => item.slug === slug);
const listProjection = (item) => {
  const { body, answer, sourceRecords, outgoingRelations, ...summary } = item;
  return summary;
};
function filterKnowledge(params = {}, collection = items) {
  if (params.random === "true") return { item: detailFor("interview-http-1", collection), total: 1 };
  const search = (params.search || "").toLocaleLowerCase();
  const matches = collection.filter((item) => (!params.section || item.section === params.section)
    && (!params.category || item.category === params.category)
    && (!params.difficulty || item.difficulty === params.difficulty)
    && (!search || `${item.title} ${item.summary || ""} ${item.question || ""} ${item.body}`.toLocaleLowerCase().includes(search)));
  const offset = Number(params.offset || 0);
  const limit = Number(params.limit || 12);
  return { items: matches.slice(offset, offset + limit).map(listProjection), total: matches.length, offset, limit };
}

describe("QA Knowledge Hub", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    const store = new Map();
    vi.stubGlobal("localStorage", {
      getItem: (key) => store.get(key) ?? null,
      setItem: (key, value) => store.set(key, String(value)),
      clear: () => store.clear(),
    });
    localStorage.clear();
    getKnowledgeItems.mockImplementation(async (params) => filterKnowledge(params));
    getKnowledgeItem.mockImplementation(async (slug) => detailFor(slug));
    getKnowledgeCategories.mockImplementation(async (section) => [...new Set(items.filter((item) => !section || item.section === section).map((item) => item.category))]);
    document.body.style.overflow = "";
  });

  it("shows three sections, loads section articles and lists their source", async () => {
    const user = userEvent.setup();
    render(<QaKnowledgeSidebar />);
    await user.click(screen.getByRole("button", { name: "QA Knowledge Hub" }));
    const dialog = screen.getByRole("dialog", { name: "QA Knowledge Hub" });
    expect(document.body.style.overflow).toBe("hidden");
    expect(within(dialog).getAllByRole("tab")).toHaveLength(3);

    await user.click(within(dialog).getByRole("tab", { name: "Architecture & Networking" }));
    await user.click(await within(dialog).findByRole("button", { name: /DNS resolution/ }));
    expect(within(dialog).getByRole("heading", { name: "DNS resolution" })).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: /RFC 1034/ })).toHaveAttribute("href", "https://www.rfc-editor.org/rfc/rfc1034.html");
  });

  it("requests a light first page and fetches an answer only when expanded", async () => {
    const user = userEvent.setup();
    render(<QaKnowledgeSidebar />);
    await user.click(screen.getByRole("button", { name: "QA Knowledge Hub" }));
    const dialog = screen.getByRole("dialog");
    const question = await within(dialog).findByText(items[0].question);
    expect(getKnowledgeItems).toHaveBeenCalledWith(expect.objectContaining({ section: "interview", limit: 12, offset: 0 }));
    expect(getKnowledgeItem).not.toHaveBeenCalled();
    await user.click(within(question.closest("article")).getByRole("button", { name: "Показати відповідь" }));
    expect(await within(question.closest("article")).findByText(/Перевірте DNS/)).toBeInTheDocument();
    expect(getKnowledgeItem).toHaveBeenCalledWith("interview-http-1");
  });

  it("loads the next page only when requested", async () => {
    const user = userEvent.setup();
    const questions = Array.from({ length: 15 }, (_, index) => ({
      ...items[0], slug: `interview-question-${index}`, question: `Question ${index + 1}`, orderIndex: index,
    }));
    getKnowledgeItems.mockImplementation(async (params = {}) => filterKnowledge(params, questions));
    getKnowledgeCategories.mockResolvedValue(["HTTP / HTTPS"]);
    render(<QaKnowledgeSidebar />);
    await user.click(screen.getByRole("button", { name: "QA Knowledge Hub" }));
    const dialog = screen.getByRole("dialog");
    expect(await within(dialog).findByText("Question 1")).toBeInTheDocument();
    expect(within(dialog).getAllByRole("article")).toHaveLength(12);
    await user.click(within(dialog).getByRole("button", { name: "Показати ще 3" }));
    await waitFor(() => expect(within(dialog).getAllByRole("article")).toHaveLength(15));
    expect(getKnowledgeItems).toHaveBeenLastCalledWith(expect.objectContaining({ section: "interview", limit: 12, offset: 12 }));
  });

  it("renders the technology reading route with reading time, contents, sources and related navigation", async () => {
    const user = userEvent.setup();
    const enriched = [
      ...items.map((item) => item.section === "tools" ? {
        ...item,
        estimatedReadingTime: 4,
        outgoingRelations: [{ relationType: "related", targetArticle: { slug: "tools-cache-2", title: "Cache invalidation", category: "Caching", summary: "Cache consistency" } }],
      } : item),
      { slug: "tools-cache-2", kind: "article", section: "tools", category: "Caching", title: "Cache invalidation", summary: "Cache consistency", body: "## Invalidating data\nAn updated value must become visible.", orderIndex: 1, estimatedReadingTime: 2, sourceRecords: [] },
    ];
    getKnowledgeItems.mockImplementation(async (params) => filterKnowledge(params, enriched));
    getKnowledgeItem.mockImplementation(async (slug) => detailFor(slug, enriched));
    render(<QaKnowledgeSidebar />);
    await user.click(screen.getByRole("button", { name: "QA Knowledge Hub" }));
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("tab", { name: "Tools & Technologies" }));
    await user.click(await within(dialog).findByRole("button", { name: /Redis cache/ }));
    expect(within(dialog).getByText("4 хв читання")).toBeInTheDocument();
    expect(within(dialog).getByRole("navigation", { name: "Зміст статті" })).toHaveTextContent("QA perspective");
    expect(within(dialog).getByRole("link", { name: /Redis Docs/ })).toHaveAttribute("href", "https://redis.io/docs/");
    await user.click(dialog.querySelector(".hub-related button"));
    expect(within(dialog).getByRole("heading", { name: "Cache invalidation" })).toBeInTheDocument();
  });

  it("reveals interview answers, filters by difficulty and searches other sections", async () => {
    const user = userEvent.setup();
    render(<QaKnowledgeSidebar />);
    await user.click(screen.getByRole("button", { name: "QA Knowledge Hub" }));
    const dialog = screen.getByRole("dialog");
    const question = within(dialog).getByText("Як локалізувати помилку 502, отриману від шлюзу?").closest("article");
    await user.click(within(question).getByRole("button", { name: "Показати відповідь" }));
    expect(await within(question).findByText(/Перевірте DNS/)).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText("Фільтр складності"), "strong-junior");
    expect(await within(dialog).findByText("Нічого не знайдено")).toBeInTheDocument();
    await user.selectOptions(within(dialog).getByLabelText("Фільтр складності"), "");
    await user.type(within(dialog).getByLabelText("Пошук по базі знань"), "Redis cache");
    await waitFor(() => expect(within(dialog).getByRole("button", { name: /Redis cache/ })).toBeInTheDocument());
    await user.click(within(dialog).getByRole("button", { name: /Redis cache/ }));
    expect(within(dialog).getByRole("heading", { name: "Redis cache" })).toBeInTheDocument();
  });

  it("closes with Escape and backdrop click while restoring page scroll", async () => {
    const user = userEvent.setup();
    render(<QaKnowledgeSidebar />);
    const trigger = screen.getByRole("button", { name: "QA Knowledge Hub" });
    await user.click(trigger);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
    expect(trigger).toHaveFocus();

    await user.click(trigger);
    fireEvent.mouseDown(document.querySelector(".hub-backdrop"), { target: document.querySelector(".hub-backdrop") });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
