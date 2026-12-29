// The sections below the conversation: what Vaani does, told in a few screens.

import { wordsIn } from "./text.js";

const $ = (id) => document.getElementById(id);

export function showAbout({ vocabulary, speak }) {
  // Parts rise into place the first time they are seen, and clips play only while seen.
  const seen = new IntersectionObserver((entries) => {
    for (const { isIntersecting, target } of entries) {
      if (target.tagName === "VIDEO") {
        if (isIntersecting) target.play().catch(() => {});
        else target.pause();
      } else if (isIntersecting) target.classList.add("seen");
    }
  }, { threshold: 0.15 });
  for (const part of document.querySelectorAll("#about .rise, #about video")) seen.observe(part);

  const choose = async (button) => {
    for (const other of $("sameSign").children) other.setAttribute("aria-pressed", other === button);
    const code = button.value;
    $("sameWords").textContent = await wordsIn(["thank_you"], vocabulary, code);
    $("sameWords").lang = code;
  };
  for (const button of $("sameSign").children) button.onclick = () => choose(button);
  choose($("sameSign").firstElementChild);
  $("sameHear").onclick = () => speak($("sameWords").lang);
  $("aboutSos").onclick = () => $("emergency").showModal();
  $("sendLink").onclick = async () => {
    const url = "https://vaani-sign.vercel.app";
    try {
      if (navigator.share) await navigator.share({ title: "Vaani", url });
      else {
        await navigator.clipboard.writeText(url);
        $("sendLink").textContent = "Link copied";
      }
    } catch (error) {
      if (error.name !== "AbortError") $("sendLink").textContent = "vaani-sign.vercel.app";
    }
  };
}
