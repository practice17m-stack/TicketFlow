export class Ticket {
  constructor({
    Id,
    Title,
    Description,
    Status,
    Category = "general",
    Priority = "low",
  }) {
    this.Id = Id;
    this.Title = Title;
    this.Description = Description;
    this.Status = Status;
    this.Category = Category;
    this.Priority = Priority;
  }
}

export const TICKET_STATUSES = Object.freeze(["нова", "в роботі", "вирішена"]);
export const TICKET_CATEGORIES = Object.freeze([
  "auth",
  "billing",
  "bug",
  "feature",
  "general",
]);
export const TICKET_PRIORITIES = Object.freeze(["low", "medium", "high"]);
export const TICKET_TITLE_MAX_LENGTH = 200;
export const TICKET_DESCRIPTION_MAX_LENGTH = 5000;

export function sortTicketsByStatusAndNewest(tickets) {
  const statusOrder = new Map(
    TICKET_STATUSES.map((status, index) => [status, index]),
  );

  return [...tickets].sort((first, second) => {
    const statusDifference =
      statusOrder.get(first.Status) - statusOrder.get(second.Status);

    if (statusDifference !== 0) {
      return statusDifference;
    }

    return Number(second.Id) - Number(first.Id);
  });
}

export function validateTicketInput(input, options = {}) {
  const allowedFields = [
    "Title",
    "Description",
    "Status",
    "Category",
    "Priority",
  ];
  const unknownFields =
    input && typeof input === "object" && !Array.isArray(input)
      ? Object.keys(input).filter((field) => !allowedFields.includes(field))
      : [];

  const title = typeof input?.Title === "string" ? input.Title.trim() : "";
  const description =
    typeof input?.Description === "string" ? input.Description.trim() : "";
  const status = input?.Status;
  const allowedStatuses = options.allowedStatuses ?? TICKET_STATUSES;
  const category =
    input?.Category === undefined ? "general" : input.Category;
  const priority = input?.Priority === undefined ? "low" : input.Priority;

  const errors = [];

  if (unknownFields.length > 0) {
    errors.push(
      `Непідтримувані поля: ${unknownFields.join(", ")}.`,
    );
  }

  if (!title) {
    errors.push("Назва є обов'язковою.");
  }

  if (title.length > TICKET_TITLE_MAX_LENGTH) {
    errors.push(`Назва не може перевищувати ${TICKET_TITLE_MAX_LENGTH} символів.`);
  }

  if (description.length > TICKET_DESCRIPTION_MAX_LENGTH) {
    errors.push(
      `Опис не може перевищувати ${TICKET_DESCRIPTION_MAX_LENGTH} символів.`,
    );
  }

  if (!allowedStatuses.includes(status)) {
    errors.push(
      `Статус має бути одним зі значень: ${allowedStatuses
        .map((value) => `"${value}"`)
        .join(", ")}.`,
    );
  }

  if (!TICKET_CATEGORIES.includes(category)) {
    errors.push(
      `Категорія має бути одним зі значень: ${TICKET_CATEGORIES.join(", ")}.`,
    );
  }

  if (!TICKET_PRIORITIES.includes(priority)) {
    errors.push(
      `Пріоритет має бути одним зі значень: ${TICKET_PRIORITIES.join(", ")}.`,
    );
  }

  if (errors.length > 0) {
    return { errors };
  }

  return {
    value: {
      Title: title,
      Description: description,
      Status: status,
      Category: category,
      Priority: priority,
    },
  };
}
