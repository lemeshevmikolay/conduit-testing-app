import api from "./api";

export default async function getKnowledgeItems(params = {}) {
  const { data } = await api.get("/api/knowledge", { params });
  return data;
}
