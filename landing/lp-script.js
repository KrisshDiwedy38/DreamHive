// Where the Django backend lives. On Vercel, the API is same-origin (routed via
// vercel.json), so this resolves to ''. Locally, landing (:8080) and the Django
// dev server (:8000) run on different ports, so we point at :8000 explicitly.
const API_BASE = window.DREAMHIVE_API_BASE
    || (location.hostname === 'localhost' || location.hostname === '127.0.0.1' ? 'http://localhost:8000' : '');


// "You pick what people see": one row is open at a time.
const options = document.querySelectorAll('.option');

options.forEach((option) => {
    option.addEventListener('click', () => {
        options.forEach((other) => {
            const isPicked = other === option;
            other.setAttribute('aria-expanded', isPicked);
            document.getElementById(other.getAttribute('aria-controls')).hidden = !isPicked;
        });
    });
});


// Waitlist form.
// The "Join the waitlist" buttons are plain links to #first-name. The browser
// scrolls to a linked input and focuses it by itself, so they need no script.
const form = document.getElementById('join-form');
const submitButton = document.getElementById('submit-button');
const formError = document.getElementById('form-error');
const joined = document.getElementById('joined');
const joinBar = document.getElementById('join-bar');

// The phone bar hides while the form (or the message that replaces it) is on screen.
new IntersectionObserver(([entry]) => {
    joinBar.hidden = entry.isIntersecting;
}).observe(document.getElementById('join-area'));

form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearErrors();
    submitButton.disabled = true;
    submitButton.textContent = 'Joining...';

    try {
        const response = await fetch(`${API_BASE}/api/waitlist/`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(Object.fromEntries(new FormData(form))),
        });

        if (response.ok) {
            showJoined();
        } else if (response.status === 400) {
            showFieldErrors(await response.json());
        } else if (response.status === 429) {
            showFormError('Too many tries from your connection. Your details are still here, so try again in an hour.');
        } else {
            showFormError('Something went wrong on our side. Your details are still here, so try again in a minute.');
        }
    } catch (error) {
        // fetch only throws when it gets no usable answer, such as no internet or a stopped server.
        console.error('Waitlist request failed:', error);
        showFormError("We couldn't reach DreamHive. Check your connection and try again. Your details are still here.");
    } finally {
        submitButton.disabled = false;
        submitButton.textContent = 'Join the waitlist';
    }
});

function clearErrors() {
    formError.hidden = true;
    form.querySelectorAll('input').forEach((input) => {
        input.removeAttribute('aria-invalid');
        document.getElementById(input.getAttribute('aria-describedby')).hidden = true;
    });
}

// Django answers with { field_name: ["message"] }, and our inputs use the same names.
function showFieldErrors(errors) {
    const badInputs = [...form.querySelectorAll('input')].filter((input) => errors[input.name]);

    if (badInputs.length === 0) {
        showFormError('Something in the form is not right. Check your details and try again.');
        return;
    }

    badInputs.forEach((input) => {
        let message = errors[input.name][0];
        if (input.name === 'email' && message.includes('already exists')) {
            message = 'That email is already on the waitlist.';
        }
        const errorText = document.getElementById(input.getAttribute('aria-describedby'));
        errorText.textContent = message;
        errorText.hidden = false;
        input.setAttribute('aria-invalid', 'true');
    });
    badInputs[0].focus();
}

function showFormError(message) {
    formError.textContent = message;
    formError.hidden = false;
}

function showJoined() {
    form.hidden = true;
    document.getElementById('clueless').hidden = true; // only one Bob on screen
    joined.hidden = false;
    joined.focus();

    // The first field is gone, so point the Join buttons at the message instead.
    document.querySelectorAll('a[href="#first-name"]').forEach((link) => {
        link.href = '#joined';
    });
}
