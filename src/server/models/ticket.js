export class Ticket {
  constructor({ Id, Title, Description, Status }) {
    this.Id = Id;
    this.Title = Title;
    this.Description = Description;
    this.Status = Status;
  }
}

export const TICKET_STATUSES = Object.freeze(["нова", "в роботі", "вирішена"]);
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

export function validateTicketInput(input) {
  const allowedFields = ["Title", "Description", "Status"];
  const unknownFields =
    input && typeof input === "object" && !Array.isArray(input)
      ? Object.keys(input).filter((field) => !allowedFields.includes(field))
      : [];

  const title = typeof input?.Title === "string" ? input.Title.trim() : "";
  const description =
    typeof input?.Description === "string" ? input.Description.trim() : "";
  const status = input?.Status;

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

  if (!TICKET_STATUSES.includes(status)) {
    errors.push('Статус має бути одним зі значень: "нова", "в роботі", "вирішена".');
  }

  if (errors.length > 0) {
    return { errors };
  }

  return {
    value: {
      Title: title,
      Description: description,
      Status: status,
    },
  };
}
