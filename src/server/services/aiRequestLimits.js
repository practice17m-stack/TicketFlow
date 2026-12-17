export const MAX_QUESTION_LENGTH = 1000;
export const MAX_TICKET_TEXT_LENGTH = 4000;

export function validateAiText(value, maximumLength, fieldName) {
  if (typeof value !== "string" || !value.trim()) {
    return { error: `${fieldName} не може бути порожнім.` };
  }

  if (Array.from(value).length > maximumLength) {
    return {
      error: `${fieldName} не може перевищувати ${maximumLength} символів.`,
    };
  }

  return { value: value.trim() };
}
