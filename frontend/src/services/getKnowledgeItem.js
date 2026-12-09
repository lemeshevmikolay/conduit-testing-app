import api from "./api";

export default async function getKnowledgeItem(slug) {
  const { data } = await api.get(`/api/knowledge/${encodeURIComponent(slug)}`);
  return data.item;
}
