import { API_BASE_URL } from "./auth";

export type ProjectItem = {
  _id: string;
  name: string;
  language: string;
  content: string;
  type: "file" | "folder";
  parentId: string | null;
};

const API_URL = `${API_BASE_URL}/api/projects`;

async function readResponse<T>(response: Response, fallback: string): Promise<T> {
  const data = (await response.json()) as T & { message?: string };

  if (!response.ok) {
    throw new Error(data.message ?? fallback);
  }

  return data;
}

export async function createProjectItem(
  projectId: string,
  name: string,
  type: "file" | "folder",
  parentId: string | null = null,
  content = "",
) {
  const response = await fetch(`${API_URL}/${projectId}/files`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name, type, parentId, content }),
  });
  const data = await readResponse<{ item: ProjectItem }>(
    response,
    "Could not create item",
  );
  return data.item;
}

export async function renameProjectItem(
  projectId: string,
  fileId: string,
  name: string,
) {
  const response = await fetch(`${API_URL}/${projectId}/files/${fileId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    credentials: "include",
    body: JSON.stringify({ name }),
  });
  const data = await readResponse<{ item: ProjectItem }>(
    response,
    "Could not rename item",
  );
  return data.item;
}

export async function deleteProjectItem(projectId: string, fileId: string) {
  const response = await fetch(`${API_URL}/${projectId}/files/${fileId}`, {
    method: "DELETE",
    credentials: "include",
  });
  const data = await readResponse<{ deletedIds: string[] }>(
    response,
    "Could not delete item",
  );
  return data.deletedIds;
}
