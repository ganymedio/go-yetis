import { explainError } from "../lib/errors";

export function ErrorNote({ message, context = "mint" }: { message: string; context?: "mint" | "proof" | "wallet" }) {
  const explained = explainError(message, context);
  if (!explained.summary) return null;
  return (
    <div className="error" role="alert">
      <p>{explained.summary}</p>
      {explained.href && explained.hrefLabel ? (
        <a href={explained.href} target="_blank" rel="noreferrer">
          {explained.hrefLabel}
        </a>
      ) : null}
    </div>
  );
}
