// Modal functionality
const modalOverlay = document.getElementById('modal-overlay');
const closeButton = document.getElementById('close-button');
const cadButtons = document.querySelectorAll('[data-trigger="form"]');
const form = document.getElementById('signup-form');
const submitButton = document.getElementById('submit-button');
const loading = document.getElementById('loading');
const successMessage = document.getElementById('success-message');
const errorMessage = document.getElementById('error-message');

// Where the Django backend lives. On Vercel, the API is same-origin (routed via
// vercel.json), so this resolves to ''. Locally, landing (:8080) and the Django
// dev server (:8000) run on different ports, so we point at :8000 explicitly.
const API_BASE = window.DREAMHIVE_API_BASE
    || (location.hostname === 'localhost' || location.hostname === '127.0.0.1' ? 'http://localhost:8000' : '');

// Open modal when CAD buttons are clicked
cadButtons.forEach(button => {
    button.addEventListener('click', function() {
        modalOverlay.classList.add('active');
        document.body.style.overflow = 'hidden'; // Prevent background scrolling
    });
});

// Close modal function
function closeModal() {
    modalOverlay.classList.remove('active');
    document.body.style.overflow = 'auto'; // Restore scrolling
    
    // Reset form
    form.reset();
    loading.style.display = 'none';
    successMessage.style.display = 'none';
    errorMessage.style.display = 'none';
    submitButton.disabled = false;
    submitButton.textContent = 'SUBMIT';
}

// Close modal when close button is clicked
closeButton.addEventListener('click', closeModal);

// Close modal when overlay (background) is clicked
modalOverlay.addEventListener('click', function(e) {
    if (e.target === modalOverlay) {
        closeModal();
    }
});

// Close modal with Escape key
document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape' && modalOverlay.classList.contains('active')) {
        closeModal();
    }
});

// Waitlist submission -> DreamHive backend
form.addEventListener('submit', async function(e) {
    e.preventDefault();

    // Show loading state
    submitButton.disabled = true;
    submitButton.textContent = 'Submitting...';
    loading.style.display = 'block';
    successMessage.style.display = 'none';
    errorMessage.style.display = 'none';

    // Get form data
    const formData = new FormData(form);
    const data = {
        first_name: formData.get('first-name'),
        last_name: formData.get('last-name'),
        email: formData.get('email')
    };

    try {
        await submitToWaitlist(data);

        // Show success message
        loading.style.display = 'none';
        successMessage.style.display = 'block';
        submitButton.textContent = 'SUCCESS!';

        // Auto-close modal after 2 seconds
        setTimeout(closeModal, 2000);

    } catch (error) {
        console.error('Submission error:', error);
        loading.style.display = 'none';
        errorMessage.textContent = error.message;
        errorMessage.style.display = 'block';

        // Reset button state
        submitButton.disabled = false;
        submitButton.textContent = 'SUBMIT';
    }
});

async function submitToWaitlist(data) {
    const response = await fetch(`${API_BASE}/api/waitlist/`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
        },
        body: JSON.stringify(data)
    });

    if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        const message = body.email?.[0] || 'There was an error submitting the form. Please try again.';
        throw new Error(message);
    }

    return await response.json();
}


// Dashboard tool tabs (Calendar / Todo list / Journal / Habit tracker)
const tabs = document.querySelectorAll('.tab');

tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
        tabs.forEach((t) => t.classList.remove('active'));
        document.querySelectorAll('.tool-mock').forEach((panel) => panel.classList.remove('active'));

        tab.classList.add('active');
        document.getElementById(tab.dataset.panel).classList.add('active');
    });
});
