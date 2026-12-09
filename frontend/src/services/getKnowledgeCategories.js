import api from "./api";

export default async function getKnowledgeCategories(section) {
  const { data } = await api.get("/api/knowledge/categories", { params: { section } });
  return data.categories?.[section] || [];
}
