"use client";
import { useState } from "react";

/** One clock time to start with, and more when they are needed. */
export function TimeFields() {
  const [count, setCount] = useState(1);
  return (
    <fieldset><legend>What time?</legend>
      <div className="stack tight">
        {Array.from({ length: count }, (_, i) => <input key={i} type="time" name="time" required={!i} aria-label={`Time ${i + 1}`} />)}
        {count < 6 && <button type="button" className="link" onClick={() => setCount(count + 1)}>Add another time</button>}
      </div>
    </fieldset>
  );
}
