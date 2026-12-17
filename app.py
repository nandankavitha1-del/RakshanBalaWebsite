
import os
import re
import sqlite3
from pathlib import Path
from functools import wraps

from flask import (
    Flask, render_template, request, redirect,
    url_for, session, flash
)
from werkzeug.security import generate_password_hash, check_password_hash

app = Flask(__name__)
app.secret_key = os.environ.get(
    "SECRET_KEY",
    "local-development-key-change-before-deployment"
)

BASE_DIR = Path(__file__).resolve().parent
DATABASE = BASE_DIR / "rakshanbala_website.db"


def get_db():
    conn = sqlite3.connect(DATABASE)
    conn.row_factory = sqlite3.Row
    return conn


def create_tables():
    conn = get_db()

    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL
        )
    """)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS emergency_contacts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            name TEXT NOT NULL,
            phone TEXT NOT NULL,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )
    """)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS sos_requests (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
            status TEXT NOT NULL DEFAULT 'DEMO'
        )
    """)

    conn.commit()
    conn.close()


def login_required(function):
    @wraps(function)
    def wrapper(*args, **kwargs):
        if "user_id" not in session:
            flash("Please login first.")
            return redirect(url_for("login"))
        return function(*args, **kwargs)
    return wrapper


@app.route("/")
def home():
    return render_template("index.html")


@app.route("/register", methods=["GET", "POST"])
def register():
    if request.method == "POST":
        name = request.form.get("name", "").strip()
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        if not name or not email or not password:
            flash("Please fill all fields.")
            return redirect(url_for("register"))

        if len(password) < 8:
            flash("Password must contain at least 8 characters.")
            return redirect(url_for("register"))

        conn = get_db()

        try:
            conn.execute(
                "INSERT INTO users (name, email, password) VALUES (?, ?, ?)",
                (name, email, generate_password_hash(password))
            )
            conn.commit()
            flash("Registration successful. Please login.")
            return redirect(url_for("login"))

        except sqlite3.IntegrityError:
            flash("This email is already registered.")
            return redirect(url_for("register"))

        finally:
            conn.close()

    return render_template("register.html")


@app.route("/login", methods=["GET", "POST"])
def login():
    if request.method == "POST":
        email = request.form.get("email", "").strip().lower()
        password = request.form.get("password", "")

        conn = get_db()
        user = conn.execute(
            "SELECT * FROM users WHERE email = ?", (email,)
        ).fetchone()
        conn.close()

        if user and check_password_hash(user["password"], password):
            session["user_id"] = user["id"]
            session["user_name"] = user["name"]
            return redirect(url_for("dashboard"))

        flash("Invalid email or password.")

    return render_template("login.html")


@app.route("/dashboard")
@login_required
def dashboard():
    conn = get_db()

    contacts = conn.execute(
        "SELECT id, name, phone FROM emergency_contacts "
        "WHERE user_id = ? ORDER BY id DESC",
        (session["user_id"],)
    ).fetchall()

    sos_requests = conn.execute(
        "SELECT created_at, status FROM sos_requests "
        "WHERE user_id = ? ORDER BY id DESC LIMIT 5",
        (session["user_id"],)
    ).fetchall()

    conn.close()

    return render_template(
        "dashboard.html",
        user_name=session["user_name"],
        contacts=contacts,
        sos_requests=sos_requests
    )


@app.route("/contacts/add", methods=["POST"])
@login_required
def add_contact():
    name = request.form.get("name", "").strip()
    phone = request.form.get("phone", "").strip()

    # Accept digits, spaces, +, - and brackets.
    if not name or not re.fullmatch(r"[0-9+\s()-]{7,20}", phone):
        flash("Enter a contact name and a valid phone number.")
        return redirect(url_for("dashboard"))

    conn = get_db()

    count = conn.execute(
        "SELECT COUNT(*) FROM emergency_contacts WHERE user_id = ?",
        (session["user_id"],)
    ).fetchone()[0]

    if count >= 5:
        flash("You can save a maximum of 5 emergency contacts.")
    else:
        conn.execute(
            "INSERT INTO emergency_contacts (user_id, name, phone) "
            "VALUES (?, ?, ?)",
            (session["user_id"], name, phone)
        )
        conn.commit()
        flash("Emergency contact saved.")

    conn.close()
    return redirect(url_for("dashboard"))


@app.route("/contacts/delete/<int:contact_id>", methods=["POST"])
@login_required
def delete_contact(contact_id):
    conn = get_db()

    conn.execute(
        "DELETE FROM emergency_contacts WHERE id = ? AND user_id = ?",
        (contact_id, session["user_id"])
    )

    conn.commit()
    conn.close()

    flash("Contact deleted.")
    return redirect(url_for("dashboard"))


@app.route("/sos", methods=["POST"])
@login_required
def sos():
    # DEMO ONLY: This records a test request.
    # It does NOT send SMS, make calls, or contact emergency services.
    conn = get_db()

    conn.execute(
        "INSERT INTO sos_requests (user_id, status) VALUES (?, 'DEMO')",
        (session["user_id"],)
    )

    conn.commit()
    conn.close()

    flash("Demo SOS request recorded. No emergency alert was sent.")
    return redirect(url_for("dashboard"))


@app.route("/logout")
def logout():
    session.clear()
    return redirect(url_for("home"))

create_tables()

if __name__ == "__main__":
    app.run(debug=False)