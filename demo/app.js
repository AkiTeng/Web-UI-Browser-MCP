const titleInput = document.getElementById("title-input");
const cardTitle = document.getElementById("card-title");
const detailsButton = document.getElementById("load-details-button");
const detailsCopy = document.getElementById("details-copy");
const detailsList = document.getElementById("details-list");
const statusPill = document.getElementById("status-pill");

titleInput.addEventListener("input", () => {
  cardTitle.textContent = titleInput.value || "UI Audit Capture Kit";
});

detailsButton.addEventListener("click", async () => {
  statusPill.textContent = "Loading";
  statusPill.style.color = "#9a3412";

  const response = await fetch("/data/details.json");
  const payload = await response.json();

  detailsCopy.textContent = payload.copy;
  detailsList.innerHTML = "";

  for (const item of payload.items) {
    const li = document.createElement("li");
    li.textContent = item;
    detailsList.appendChild(li);
  }

  statusPill.textContent = "Loaded";
  statusPill.style.color = "#0f766e";
});

