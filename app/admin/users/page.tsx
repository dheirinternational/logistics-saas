"use client"

import { Table } from "@/components/admin/table/Table"
import SearchComponent from "@/components/admin/users/SearchComponent"
import { DHEIRLoader } from "@/components/ui/DHEIRLoader"
import { User } from "@/types/entityTypeDef"
import { createColumnHelper } from "@tanstack/react-table"
import { IconUser, IconUserShield, IconUsers, IconUsersGroup } from "@tabler/icons-react"
import { NextPage } from "next"
import { useEffect, useMemo, useState } from "react"
import { toast } from "@/lib/ui/toast"

interface CustomerDetails extends User {
    code: string
    street?: string
    city?: string
    state?: string
    country?: string
    postal_code?: string
    full_address?: string
}

type RoleFilter = "all" | "customer" | "admin" | "staff"

type FilterParams = {
    search: string
}

const ROLE_FILTER_LABELS: Record<RoleFilter, string> = {
    all: "All users",
    customer: "Customers",
    admin: "Admins",
    staff: "Staff",
}

const columnHelper = createColumnHelper<CustomerDetails>()

const Page: NextPage = () => {
    const [users, setUsers] = useState<CustomerDetails[]>([])
    const [isDataLoading, setIsDataLoading] = useState(true)
    const [error, setError] = useState<string | null>(null)
    const [roleFilter, setRoleFilter] = useState<RoleFilter>("all")
    const [filterValues, setFilterValues] = useState<FilterParams>({
        search: "",
    })

    useEffect(() => {
        const fetchUsers = async () => {
            setIsDataLoading(true)
            try {
                const res = await fetch("/api/users", { credentials: "include" })
                const result = await res.json()

                if (!res.ok) {
                    toast.error(result.message)
                    setError(result.message)
                    return
                }

                setUsers(result.data ?? [])
            } catch (err) {
                toast.error("ERR:: Getting users data from database")
                console.log("ERR:: Getting users data from database", err)
            } finally {
                setIsDataLoading(false)
            }
        }

        fetchUsers()
    }, [])

    const filteredData = useMemo(() => {
        const byRole =
            roleFilter === "all"
                ? users
                : users.filter((x) => String(x.role || "").toLowerCase() === roleFilter)

        const q = filterValues.search.trim().toLowerCase()
        if (!q) return byRole

        return byRole.filter(
            (x) =>
                x.email?.toLowerCase().includes(q) ||
                x.code?.toLowerCase().includes(q) ||
                x.first_name?.toLowerCase().includes(q) ||
                x.last_name?.toLowerCase().includes(q) ||
                x.full_address?.toLowerCase().includes(q) ||
                x.city?.toLowerCase().includes(q) ||
                x.state?.toLowerCase().includes(q)
        )
    }, [users, roleFilter, filterValues.search])

    const stats = useMemo(() => {
        const total = users.length
        const customers = users.filter((x) => x.role === "customer").length
        const admins = users.filter((x) => x.role === "admin").length
        const staff = users.filter((x) => x.role === "staff").length
        return { total, customers, admins, staff }
    }, [users])

    const columnDef = [
        columnHelper.accessor("last_name", {
            header: "Last name",
        }),
        columnHelper.accessor("first_name", {
            header: "First name",
        }),
        columnHelper.accessor("code", {
            header: "Customer code",
        }),
        columnHelper.accessor("email", {
            header: "Email",
        }),
        columnHelper.accessor("phone", {
            header: "Phone",
            cell: ({ getValue }) => getValue() || "-",
        }),
        columnHelper.accessor("role", {
            header: "Role",
            cell: ({ row }) => {
                const role = String(row.original.role || "customer").toLowerCase()
                const staffRole = (row.original as CustomerDetails & { staff_role?: string | null }).staff_role
                const badgeStyle =
                    role === "admin"
                        ? { background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe" }
                        : role === "staff"
                          ? { background: "#fef3c7", color: "#92400e", border: "1px solid #fde68a" }
                          : { background: "#f1f5f9", color: "#334155", border: "1px solid #e2e8f0" }
                const label =
                    role === "staff" && staffRole
                        ? `Staff (${staffRole.replace(/_/g, " ")})`
                        : role.charAt(0).toUpperCase() + role.slice(1)
                return (
                    <span
                        style={{
                            ...badgeStyle,
                            display: "inline-block",
                            padding: "2px 8px",
                            borderRadius: "999px",
                            fontSize: "11px",
                            fontWeight: 600,
                            whiteSpace: "nowrap",
                            textTransform: "capitalize",
                        }}
                    >
                        {label}
                    </span>
                )
            },
        }),
        columnHelper.accessor("full_address", {
            header: "Delivery Address",
            cell: ({ row }) => {
                const item = row.original
                const addr = item.full_address || [item.street, item.city, item.state, item.country].filter(Boolean).join(", ")
                return (
                    <span style={{ fontSize: "13px", color: addr ? "var(--color-dheir-ink)" : "var(--color-dheir-muted)", maxWidth: "260px", display: "inline-block", lineHeight: "1.4" }}>
                        {addr || "No address provided"}
                    </span>
                )
            },
        }),
        columnHelper.accessor("created_at", {
            header: "Joined at",
            cell: ({ getValue }) => <span>{new Date(getValue()).toDateString()}</span>,
        }),
    ]

    const deleteUsers = async (rows: CustomerDetails[]) => {
        const ids = rows.map((r) => Number(r.id)).filter((x) => Number.isFinite(x))
        if (ids.length === 0) return

        try {
            const results = await Promise.all(
                ids.map(async (id) => {
                    const res = await fetch(`/api/users/${id}`, {
                        method: "DELETE",
                        credentials: "include",
                    })
                    const payload = await res.json().catch(() => ({ message: "Delete failed" }))
                    return {
                        ok: res.ok,
                        id,
                        message: (payload.message as string) || `Delete failed (${res.status})`,
                    }
                })
            )

            const failed = results.filter((r) => !r.ok)
            if (failed.length > 0) {
                console.error("User delete failures:", failed)
                const firstError = failed[0]?.message || "Delete failed"
                toast.error(
                    failed.length === 1
                        ? firstError
                        : `Could not delete ${failed.length} user(s). ${firstError}`
                )
            } else {
                toast.success("Deleted")
            }
            // Refresh list
            const res = await fetch("/api/users", { credentials: "include" })
            const result = await res.json()
            if (res.ok) setUsers(result.data ?? [])
        } catch (err) {
            console.error(err)
            toast.error("Could not delete users")
        }
    }

    return (
        <div className="portal-home">
            <header className="portal-home__greeting">
                <div>
                    <p className="portal-home__greeting-label">Admin</p>
                    <h1 className="portal-home__greeting-title">Users</h1>
                    <p className="portal-home__greeting-sub">Manage and view all user related data.</p>
                </div>
            </header>

            {isDataLoading ? (
                <div className="portal-home__panel portal-home__loader">
                    <DHEIRLoader color="var(--color-dheir-blue)" size={12} />
                </div>
            ) : (
                <>
                    <div className="portal-home__stats" role="group" aria-label="Filter users by role">
                        {([
                            { key: "all" as RoleFilter, label: "Total", value: stats.total, hint: "All accounts", icon: IconUsers },
                            { key: "customer" as RoleFilter, label: "Customers", value: stats.customers, hint: "Portal users", icon: IconUser },
                            { key: "admin" as RoleFilter, label: "Admins", value: stats.admins, hint: "Admin access", icon: IconUserShield },
                            { key: "staff" as RoleFilter, label: "Staff", value: stats.staff, hint: "Team members", icon: IconUsersGroup },
                        ]).map(({ key, label, value, hint, icon: Icon }) => {
                            const isActive = roleFilter === key
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    className="portal-home__stat-card"
                                    aria-pressed={isActive}
                                    onClick={() => setRoleFilter(key)}
                                    style={{
                                        cursor: "pointer",
                                        textAlign: "left",
                                        width: "100%",
                                        border: isActive
                                            ? "1.5px solid var(--color-dheir-blue, #1a5fff)"
                                            : undefined,
                                        background: isActive ? "#eff6ff" : undefined,
                                        boxShadow: isActive
                                            ? "0 0 0 3px rgba(26, 95, 255, 0.12)"
                                            : undefined,
                                        transition: "all 150ms ease",
                                    }}
                                >
                                    <span
                                        className="portal-home__stat-card-icon"
                                        aria-hidden
                                        style={isActive ? { background: "var(--color-dheir-blue, #1a5fff)", color: "#ffffff" } : undefined}
                                    >
                                        <Icon size={22} stroke={1.5} />
                                    </span>
                                    <span className="portal-home__stat-card-body">
                                        <span className="portal-home__stat-card-label">{label}</span>
                                        <span className="portal-home__stat-card-value">{value}</span>
                                        <span className="portal-home__stat-card-hint">
                                            {isActive ? "Showing now" : hint}
                                        </span>
                                    </span>
                                </button>
                            )
                        })}
                    </div>

                    <section className="portal-home__panel" aria-label="User filters">
                        <div className="portal-home__panel-head">
                            <div>
                                <h2 className="portal-home__section-title">Filters</h2>
                                <p className="portal-home__section-sub">
                                    Search by customer code, email, or name, or click a card above to filter by role.
                                </p>
                            </div>
                        </div>
                        <SearchComponent filter={filterValues} setFilter={setFilterValues} />
                    </section>

                    <section className="portal-home__panel" aria-labelledby="user-records-heading">
                        <div className="portal-home__panel-head">
                            <div>
                                <h2 id="user-records-heading" className="portal-home__section-title">
                                    {ROLE_FILTER_LABELS[roleFilter]} ({filteredData.length})
                                </h2>
                                <p className="portal-home__section-sub">
                                    {roleFilter === "all"
                                        ? "A list of all users in the system."
                                        : `Showing ${ROLE_FILTER_LABELS[roleFilter].toLowerCase()} only.`}
                                </p>
                            </div>
                            {roleFilter !== "all" ? (
                                <button
                                    type="button"
                                    className="portal-home__btn portal-home__btn--secondary"
                                    onClick={() => setRoleFilter("all")}
                                >
                                    Show all users
                                </button>
                            ) : null}
                        </div>

                        {error ? (
                            <div className="portal-home__panel-empty">
                                <p className="portal-home__section-sub" style={{ color: "var(--color-dheir-red)" }}>
                                    {error}
                                </p>
                            </div>
                        ) : (
                            <Table
                                importedData={filteredData}
                                columnDef={columnDef}
                                globalFilter={filterValues.search}
                                enableRowSelection
                                getRowId={(row) => String(row.id)}
                                onDeleteSelected={deleteUsers}
                            />
                        )}
                    </section>
                </>
            )}
        </div>
    )
}

export default Page
