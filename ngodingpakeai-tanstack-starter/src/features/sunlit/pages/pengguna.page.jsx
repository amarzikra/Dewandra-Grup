import { useEffect, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { storeLogos } from "@/config/dewandra";
import { formatDateTime } from "@/features/sunlit/format";

function isValidEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function initials(name) {
  return name
    .split(" ")
    .filter(Boolean)
    .map((part) => part[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
}

export default function Page({ data }) {
  const router = useRouter();
  const users = data.users;
  const stores = data.stores;
  const activities = data.activities;
  const [addOpen, setAddOpen] = useState(false);
  const [form, setForm] = useState({
    name: "",
    email: "",
    password: "",
    role: "cashier",
    storeId: stores[0]?.id ?? "",
  });
  const [errors, setErrors] = useState({});
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const addRef = useRef(null);
  const nameRef = useRef(null);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);
  const storeRef = useRef(null);

  useEffect(() => {
    if (addOpen && addRef.current && !addRef.current.open) {
      addRef.current.showModal();
    }
  }, [addOpen]);

  useEffect(() => {
    if (!addOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [addOpen]);

  const ownerCount = users.filter((user) => user.role === "admin").length;
  const cashierCount = users.filter((user) => user.role === "user").length;
  const inactiveCount = users.filter((user) => !user.active).length;

  function openAdd() {
    setForm({
      name: "",
      email: "",
      password: "",
      role: "cashier",
      storeId: stores[0]?.id ?? "",
    });
    setErrors({});
    setAddOpen(true);
  }

  function updateField(field, value) {
    setForm((previous) => ({ ...previous, [field]: value }));
    if (errors[field]) {
      setErrors((previous) => {
        const next = { ...previous };
        delete next[field];
        return next;
      });
    }
  }

  function handleRoleChange(role) {
    setForm((previous) => ({
      ...previous,
      role,
      storeId:
        role === "cashier" && !previous.storeId
          ? (stores[0]?.id ?? "")
          : previous.storeId,
    }));
    if (errors.store) {
      setErrors((previous) => {
        const next = { ...previous };
        delete next.store;
        return next;
      });
    }
  }

  async function addUser(event) {
    event.preventDefault();
    const nextErrors = {};
    if (!form.name.trim()) {
      nextErrors.name = "Nama wajib diisi.";
    }
    if (!form.email.trim()) {
      nextErrors.email = "Email wajib diisi.";
    } else if (!isValidEmail(form.email.trim())) {
      nextErrors.email = "Masukkan alamat email yang valid.";
    } else if (
      users.some(
        (user) => user.email.toLowerCase() === form.email.trim().toLowerCase(),
      )
    ) {
      nextErrors.email = "Email sudah digunakan.";
    }
    if (form.password.length < 8) {
      nextErrors.password = "Kata sandi minimal 8 karakter.";
    }
    if (form.role === "cashier" && !form.storeId) {
      nextErrors.store = "Pilih toko untuk kasir.";
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.name && nameRef.current) {
        nameRef.current.focus();
      } else if (nextErrors.email && emailRef.current) {
        emailRef.current.focus();
      } else if (nextErrors.password && passwordRef.current) {
        passwordRef.current.focus();
      } else if (nextErrors.store && storeRef.current) {
        storeRef.current.focus();
      }
      return;
    }

    const role = form.role === "owner" ? "admin" : "user";
    setSaving(true);
    try {
      const response = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          email: form.email.trim(),
          password: form.password,
          role,
          storeId: role === "admin" ? null : form.storeId,
        }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body?.error?.message || "Pengguna gagal ditambahkan. Coba lagi.",
        );
      }
      addRef.current?.close();
      setNotice("Pengguna " + form.name.trim() + " ditambahkan.");
      await router.invalidate();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Pengguna gagal ditambahkan. Coba lagi.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function toggleUser(user) {
    if (user.role === "admin") return;
    const nextActive = !user.active;
    setSaving(true);
    try {
      const response = await fetch(`/api/admin/users/${user.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ active: nextActive }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(
          body?.error?.message || "Status akun gagal diubah. Coba lagi.",
        );
      }
      setNotice(
        "Akun " + user.name + (nextActive ? " diaktifkan." : " dinonaktifkan."),
      );
      await router.invalidate();
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Status akun gagal diubah. Coba lagi.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="pengguna-root">
      <header className="pengguna-header">
        <div className="pengguna-header-copy">
          <p className="pengguna-kicker">Akun & hak akses</p>
          <h1 className="pengguna-title">Pengguna & akses.</h1>
          <p className="pengguna-lede">
            Atur akun kasir, peran, dan akses toko dari satu tempat.
          </p>
        </div>
        <div className="pengguna-header-actions">
          <span className="pengguna-chip">
            <iconify-icon
              icon="lucide:database"
              aria-hidden="true"
              style={{ fontSize: "14px" }}
            ></iconify-icon>
            Data database
          </span>
          <button type="button" className="pengguna-primary" onClick={openAdd}>
            <iconify-icon
              icon="lucide:user-plus"
              aria-hidden="true"
              style={{ fontSize: "18px" }}
            ></iconify-icon>
            Tambah pengguna
          </button>
        </div>
      </header>

      <section className="pengguna-summary" aria-label="Ringkasan pengguna">
        <div className="pengguna-summary-grid">
          <div>
            <p className="pengguna-metric-label">Total pengguna</p>
            <p className="pengguna-metric-value">{users.length}</p>
            <p className="pengguna-metric-sub">Pemilik dan kasir</p>
          </div>
          <div>
            <p className="pengguna-metric-label">Pemilik</p>
            <p className="pengguna-metric-value">{ownerCount}</p>
            <p className="pengguna-metric-sub">Akses semua toko</p>
          </div>
          <div>
            <p className="pengguna-metric-label">Kasir</p>
            <p className="pengguna-metric-value">{cashierCount}</p>
            <p className="pengguna-metric-sub">Satu toko per akun</p>
          </div>
          <div>
            <p className="pengguna-metric-label">Nonaktif</p>
            <p className="pengguna-metric-value">{inactiveCount}</p>
            <p className="pengguna-metric-sub">Tidak dapat masuk</p>
          </div>
        </div>
      </section>

      <div className="pengguna-grid">
        <section className="pengguna-card">
          <div className="pengguna-panel-head">
            <div>
              <h2 className="pengguna-panel-title">Daftar pengguna</h2>
              <p className="pengguna-panel-sub">
                Peran pemilik dan kasir dengan akses toko masing-masing.
              </p>
            </div>
            <span className="pengguna-count">{users.length} akun</span>
          </div>

          <div className="pengguna-table-scroll">
            <table className="pengguna-table">
              <caption className="pengguna-sr-only">
                Daftar akun pengguna
              </caption>
              <thead>
                <tr>
                  <th scope="col">Nama</th>
                  <th scope="col">Peran</th>
                  <th scope="col">Toko</th>
                  <th scope="col">Status</th>
                  <th scope="col">Terakhir masuk</th>
                  <th scope="col">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <div className="pengguna-user-cell">
                        <span className="pengguna-avatar" aria-hidden="true">
                          {initials(user.name)}
                        </span>
                        <span className="pengguna-user-copy">
                          <span className="pengguna-user-name">
                            {user.name}
                          </span>
                          <span className="pengguna-user-email">
                            {user.email}
                          </span>
                        </span>
                      </div>
                    </td>
                    <td>
                      <span className="pengguna-role">
                        {user.role === "admin" ? "Pemilik" : "Kasir"}
                      </span>
                    </td>
                    <td>
                      <span className="store-cell">
                        {user.storeSlug ? (
                          <img
                            className="store-cell-logo"
                            src={storeLogos[user.storeSlug]}
                            alt=""
                            loading="lazy"
                            decoding="async"
                          />
                        ) : null}
                        {user.storeName ?? "Semua toko"}
                      </span>
                    </td>
                    <td>
                      <span className="pengguna-status">
                        <iconify-icon
                          className="pengguna-status-icon"
                          data-tone={user.active ? "positive" : "danger"}
                          icon={
                            user.active
                              ? "lucide:circle-check"
                              : "lucide:x-circle"
                          }
                          aria-hidden="true"
                          style={{ fontSize: "14px" }}
                        ></iconify-icon>
                        {user.active ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>
                    <td className="pengguna-last-login">
                      {user.lastLogin
                        ? formatDateTime(user.lastLogin)
                        : "Belum masuk"}
                    </td>
                    <td>
                      {user.role === "admin" ? (
                        <span className="pengguna-owner-note">Akses penuh</span>
                      ) : (
                        <button
                          type="button"
                          className={
                            user.active
                              ? "pengguna-action pengguna-action-danger"
                              : "pengguna-action"
                          }
                          aria-label={
                            (user.active
                              ? "Nonaktifkan akun "
                              : "Aktifkan akun ") + user.name
                          }
                          disabled={saving}
                          onClick={() => toggleUser(user)}
                        >
                          {user.active ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="pengguna-table-hint">
            Geser tabel untuk melihat semua kolom.
          </p>
          <p className="pengguna-table-note">
            Pemilik melihat semua toko; kasir hanya melihat toko yang
            ditugaskan.
          </p>
        </section>

        <aside className="pengguna-card">
          <div className="pengguna-panel-head">
            <div>
              <h2 className="pengguna-panel-title">Aktivitas penting</h2>
              <p className="pengguna-panel-sub">
                Jejak perubahan akun dan operasional.
              </p>
            </div>
          </div>

          <ul className="pengguna-activity-list">
            {activities.map((activity) => (
              <li className="pengguna-activity-item" key={activity.id}>
                <span
                  className="pengguna-activity-icon"
                  data-tone={activity.tone}
                >
                  <iconify-icon
                    icon={activity.icon}
                    aria-hidden="true"
                    style={{ fontSize: "15px" }}
                  ></iconify-icon>
                </span>
                <span className="pengguna-activity-copy">
                  <span className="pengguna-activity-text">
                    {activity.text}
                  </span>
                  <span className="pengguna-activity-time">
                    {formatDateTime(activity.time)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p className="pengguna-activity-note">
            Aktivitas terbaru dari perubahan akun tersimpan di sistem.
          </p>
        </aside>
      </div>

      <div
        className="pengguna-toast-region"
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {notice ? (
          <div className="pengguna-toast">
            <iconify-icon
              icon="lucide:info"
              aria-hidden="true"
              style={{
                flex: "0 0 auto",
                fontSize: "18px",
                color: "var(--color-accent-text)",
              }}
            ></iconify-icon>
            <div className="pengguna-toast-copy">
              <span className="pengguna-toast-title">Pemberitahuan</span>
              <span className="pengguna-toast-text">{notice}</span>
            </div>
            <button
              type="button"
              className="pengguna-toast-close"
              aria-label="Tutup pemberitahuan"
              onClick={() => setNotice("")}
            >
              <iconify-icon
                icon="lucide:x"
                aria-hidden="true"
                style={{ fontSize: "16px" }}
              ></iconify-icon>
            </button>
          </div>
        ) : null}
      </div>

      <dialog
        ref={addRef}
        className="pengguna-dialog"
        aria-labelledby="pengguna-dialog-title"
        onClose={() => setAddOpen(false)}
        onClick={(event) => {
          if (event.target === event.currentTarget) {
            event.currentTarget.close();
          }
        }}
      >
        {addOpen ? (
          <div className="pengguna-dialog-inner">
            <div className="pengguna-dialog-top">
              <div>
                <h2
                  className="pengguna-dialog-title"
                  id="pengguna-dialog-title"
                >
                  Tambah pengguna
                </h2>
                <p className="pengguna-dialog-sub">
                  Buat akun kasir atau pemilik baru.
                </p>
              </div>
              <button
                type="button"
                className="pengguna-dialog-close"
                aria-label="Tutup form pengguna"
                onClick={() => addRef.current?.close()}
              >
                <iconify-icon
                  icon="lucide:x"
                  aria-hidden="true"
                  style={{ fontSize: "18px" }}
                ></iconify-icon>
              </button>
            </div>

            <form className="pengguna-form" onSubmit={addUser} noValidate>
              <div className="pengguna-form-row">
                <div className="pengguna-form-field">
                  <label
                    className="pengguna-form-label"
                    htmlFor="pengguna-name"
                  >
                    Nama
                  </label>
                  <input
                    ref={nameRef}
                    id="pengguna-name"
                    className="pengguna-form-input"
                    type="text"
                    autoComplete="name"
                    value={form.name}
                    aria-invalid={errors.name ? "true" : "false"}
                    aria-describedby={
                      errors.name ? "pengguna-name-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("name", event.target.value)
                    }
                  />
                  {errors.name ? (
                    <p className="pengguna-form-error" id="pengguna-name-error">
                      <iconify-icon
                        icon="lucide:triangle-alert"
                        aria-hidden="true"
                        style={{ fontSize: "14px" }}
                      ></iconify-icon>
                      {errors.name}
                    </p>
                  ) : null}
                </div>

                <div className="pengguna-form-field">
                  <label
                    className="pengguna-form-label"
                    htmlFor="pengguna-email"
                  >
                    Email
                  </label>
                  <input
                    ref={emailRef}
                    id="pengguna-email"
                    className="pengguna-form-input"
                    type="email"
                    autoComplete="email"
                    value={form.email}
                    aria-invalid={errors.email ? "true" : "false"}
                    aria-describedby={
                      errors.email ? "pengguna-email-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("email", event.target.value)
                    }
                  />
                  {errors.email ? (
                    <p
                      className="pengguna-form-error"
                      id="pengguna-email-error"
                    >
                      <iconify-icon
                        icon="lucide:triangle-alert"
                        aria-hidden="true"
                        style={{ fontSize: "14px" }}
                      ></iconify-icon>
                      {errors.email}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="pengguna-form-row">
                <div className="pengguna-form-field">
                  <label
                    className="pengguna-form-label"
                    htmlFor="pengguna-password"
                  >
                    Kata sandi
                  </label>
                  <input
                    ref={passwordRef}
                    id="pengguna-password"
                    className="pengguna-form-input"
                    type="password"
                    autoComplete="new-password"
                    value={form.password}
                    aria-invalid={errors.password ? "true" : "false"}
                    aria-describedby={
                      errors.password ? "pengguna-password-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("password", event.target.value)
                    }
                  />
                  {errors.password ? (
                    <p
                      className="pengguna-form-error"
                      id="pengguna-password-error"
                    >
                      <iconify-icon
                        icon="lucide:triangle-alert"
                        aria-hidden="true"
                        style={{ fontSize: "14px" }}
                      ></iconify-icon>
                      {errors.password}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="pengguna-form-row">
                <div className="pengguna-form-field">
                  <label
                    className="pengguna-form-label"
                    htmlFor="pengguna-role"
                  >
                    Peran
                  </label>
                  <select
                    id="pengguna-role"
                    className="pengguna-form-select"
                    value={form.role}
                    onChange={(event) => handleRoleChange(event.target.value)}
                  >
                    <option value="cashier">Kasir</option>
                    <option value="owner">Pemilik</option>
                  </select>
                </div>

                <div className="pengguna-form-field">
                  <label
                    className="pengguna-form-label"
                    htmlFor="pengguna-store"
                  >
                    Toko
                  </label>
                  <select
                    ref={storeRef}
                    id="pengguna-store"
                    className="pengguna-form-select"
                    value={form.storeId}
                    disabled={form.role === "owner"}
                    aria-invalid={errors.store ? "true" : "false"}
                    aria-describedby={
                      errors.store ? "pengguna-store-error" : undefined
                    }
                    onChange={(event) =>
                      updateField("storeId", event.target.value)
                    }
                  >
                    {stores.map((store) => (
                      <option value={store.id} key={store.id}>
                        {store.name}
                      </option>
                    ))}
                  </select>
                  {errors.store ? (
                    <p
                      className="pengguna-form-error"
                      id="pengguna-store-error"
                    >
                      <iconify-icon
                        icon="lucide:triangle-alert"
                        aria-hidden="true"
                        style={{ fontSize: "14px" }}
                      ></iconify-icon>
                      {errors.store}
                    </p>
                  ) : null}
                </div>
              </div>

              {form.role === "owner" ? (
                <p className="pengguna-form-note">
                  Pemilik memiliki akses ke semua toko. Pilihan toko
                  dinonaktifkan.
                </p>
              ) : null}

              <p
                className="pengguna-form-status"
                role="status"
                aria-live="polite"
              >
                {Object.keys(errors).length > 0
                  ? "Periksa " +
                    Object.keys(errors).length +
                    " kolom yang perlu diperbaiki."
                  : ""}
              </p>

              <div className="pengguna-dialog-actions">
                <button
                  type="submit"
                  className="pengguna-dialog-primary"
                  disabled={saving}
                >
                  {saving ? "Menyimpan..." : "Simpan pengguna"}
                </button>
                <button
                  type="button"
                  className="pengguna-dialog-secondary"
                  onClick={() => addRef.current?.close()}
                >
                  Batal
                </button>
              </div>
              <p className="pengguna-dialog-note">
                Akun baru langsung aktif. Bagikan email dan kata sandi ini
                kepada pengguna yang bersangkutan.
              </p>
            </form>
          </div>
        ) : null}
      </dialog>
    </div>
  );
}
