/* Мобільне меню, фільтр карток тварин і демонстраційна обробка форм. */

document.addEventListener("DOMContentLoaded", () => {
    // Бургер-меню: оновлюємо і клас меню, і стан aria-expanded.
    const menuButton = document.querySelector("[data-menu-toggle]");
    const navigation = document.querySelector(".site-nav");

    if (menuButton && navigation) {
        const closeMenu = () => {
            menuButton.setAttribute("aria-expanded", "false");
            menuButton.setAttribute("aria-label", "Відкрити меню");
            navigation.classList.remove("nav_open");
        };

        menuButton.addEventListener("click", () => {
            const isOpen = menuButton.getAttribute("aria-expanded") === "true";
            menuButton.setAttribute("aria-expanded", String(!isOpen));
            menuButton.setAttribute("aria-label", isOpen ? "Відкрити меню" : "Закрити меню");
            navigation.classList.toggle("nav_open", !isOpen);
        });

        navigation.querySelectorAll("a").forEach((link) => {
            link.addEventListener("click", closeMenu);
        });

        document.addEventListener("keydown", (event) => {
            if (event.key === "Escape") closeMenu();
        });

        window.addEventListener("resize", () => {
            if (window.innerWidth >= 768) closeMenu();
        });
    }

    // Пошук і фільтри на сторінці pets.html.
    const filterForm = document.querySelector("[data-pet-filters]");

    if (filterForm) {
        const queryInput = filterForm.querySelector('input[name="q"]');
        const speciesSelect = filterForm.querySelector('select[name="species"]');
        const regionSelect = filterForm.querySelector('select[name="region"]');
        const cards = Array.from(document.querySelectorAll("[data-pet-card]"));
        const categories = Array.from(document.querySelectorAll("[data-pet-category]"));
        const countOutput = document.querySelector("#pet-count");
        const emptyState = document.querySelector("[data-empty-state]");

        const applyFilters = () => {
            const query = queryInput.value.trim().toLocaleLowerCase("uk");
            const species = speciesSelect.value;
            const region = regionSelect.value;
            let visibleCount = 0;

            cards.forEach((card) => {
                const matchesQuery = !query || card.dataset.search.toLocaleLowerCase("uk").includes(query);
                const matchesSpecies = !species || card.dataset.species === species;
                const matchesRegion = !region || card.dataset.region === region;
                const isVisible = matchesQuery && matchesSpecies && matchesRegion;

                card.hidden = !isVisible;
                if (isVisible) visibleCount += 1;
            });

            categories.forEach((category) => {
                const hasVisibleCards = category.querySelector("[data-pet-card]:not([hidden])");
                category.hidden = !hasVisibleCards;
            });

            countOutput.textContent = `Знайдено ${visibleCount} ${getPetWord(visibleCount)}`;
            emptyState.hidden = visibleCount !== 0;
        };

        filterForm.addEventListener("submit", (event) => {
            event.preventDefault();
            applyFilters();
        });
        queryInput.addEventListener("input", applyFilters);
        speciesSelect.addEventListener("change", applyFilters);
        regionSelect.addEventListener("change", applyFilters);
        filterForm.addEventListener("reset", () => window.setTimeout(applyFilters, 0));
        applyFilters();
    }

    // Перевірка збігу пароля та його підтвердження.
    const passwordForm = document.querySelector("[data-password-form]");

    if (passwordForm) {
        const password = passwordForm.querySelector('input[name="password"]');
        const confirmation = passwordForm.querySelector('input[name="password_confirm"]');

        const validatePasswords = () => {
            if (confirmation.value && password.value !== confirmation.value) {
                confirmation.setCustomValidity("Паролі не збігаються.");
            } else {
                confirmation.setCustomValidity("");
            }
        };

        password.addEventListener("input", validatePasswords);
        confirmation.addEventListener("input", validatePasswords);
    }

    // Демонстраційні форми: перевірка працює у браузері, але дані не надсилаються на сервер.
    document.querySelectorAll("[data-demo-form]").forEach((form) => {
        form.addEventListener("submit", (event) => {
            event.preventDefault();

            if (!form.reportValidity()) return;

            const message = form.querySelector("[data-form-message]");
            if (message) {
                message.textContent = "Форму перевірено. Це демонстраційний режим: підключіть сервер для реального надсилання даних.";
            }
        });
    });
});

function getPetWord(number) {
    const lastTwoDigits = number % 100;
    const lastDigit = number % 10;

    if (lastTwoDigits >= 11 && lastTwoDigits <= 14) return "тваринок";
    if (lastDigit === 1) return "тваринка";
    if (lastDigit >= 2 && lastDigit <= 4) return "тваринки";
    return "тваринок";
}
