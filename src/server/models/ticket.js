export class Ticket {
  constructor({ Id, Title, Description, Status }) {
    this.Id = Id;
    this.Title = Title;
    this.Description = Description;
    this.Status = Status;
  }
}

export const TICKET_STATUSES = Object.freeze(["нова", "в роботі", "вирішена"]);

export function validateTicketInput(input) {
  const title = typeof input?.Title === "string" ? input.Title.trim() : "";
  const description =
    typeof input?.Description === "string" ? input.Description.trim() : "";
  const status = input?.Status;

  const errors = [];

  if (!title) {
    errors.push("Назва є обов'язковою.");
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
