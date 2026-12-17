/**
 * Data loading layer for topics index and topic question banks.
 */

export async function fetchTopics() {
  const response = await fetch("data/topics.json");
  if (!response.ok) {
    throw new Error(`Не вдалося завантажити список тем (HTTP ${response.status})`);
  }
  return response.json();
}

export async function fetchTopicQuestions(filePath) {
  const response = await fetch(filePath);
  if (!response.ok) {
    throw new Error(`Не вдалося завантажити завдання теми (HTTP ${response.status})`);
  }
  return response.json();
}
