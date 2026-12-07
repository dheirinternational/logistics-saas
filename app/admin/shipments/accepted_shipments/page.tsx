"use client"

import SearchComponent from '@/components/admin/shipments/accepted/SearchComponent'
import { Table } from '@/components/admin/table/Table'
import { generateTrackingNumber } from '@/lib/generators/generateTrackingNumber'
import { useShipmentStore } from '@/store/shipmentsStore'
import { useEditModalStore } from '@/types/editModalStore'
import { Shipment } from '@/types/entityTypeDef'
import { ShipmentStatus } from '@/types/statusTypes'
import { createColumnHelper } from '@tanstack/react-table'
import { NextPage } from 'next'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { DHEIRLoader } from "@/components/ui/DHEIRLoader"
import { deleteSelectedRows, formatDeleteFailures } from "@/lib/admin/deleteSelected"
import {
  getShipmentDisplayUpdatedAt,
  sortShipmentsByRecentUpdate,
} from "@/lib/shipments/sortingRules"
import { matchesStatusFilter } from "@/lib/admin/tableFilters"
import { toast } from "@/lib/ui/toast"
import { PortalPackageStatusBadge } from "@/components/portal/packages/PortalPackageStatusBadge"
import { getShipmentStatusLabel, getShipmentStatusVariant } from "@/lib/portal/packageStatus"
import { IconChecks, IconClock, IconInbox, IconPackage, IconPlane, IconTruck } from "@tabler/icons-react"

import { ShipmentBarcodeCell } from '@/components/admin/shipments/ShipmentBarcodeCell'

export type SearchProps = {
    search: string,
    status: string,
}

type currentSelectedStatus = {
    status: ShipmentStatus | ""
}

const columnHelper = createColumnHelper<Shipment>()


const Page: NextPage = () => {

    const { setSelectedShipment, shipmentTrigger } = useShipmentStore()
    const openModal = useEditModalStore((s) => s.openModal)

    const [shipments, setShipments] = useState<Shipment[]>([])
    const [filterValues, setFilterValues] = useState<SearchProps>({
        search: "",
        status: ""
    })
    const [channelFilter, setChannelFilter] = useState<string>("")

    useEffect(() => {
        const params = new URLSearchParams(window.location.search)
        const initialStatus = params.get("status")?.trim() || ""
        const initialChannel = params.get("channel")?.trim() || ""
        if (initialStatus) {
            setFilterValues((prev) => ({ ...prev, status: initialStatus }))
        }
        if (initialChannel) {
            setChannelFilter(initialChannel)
        }
    }, [])


    const [isModalActive, setIsModalActive] = useState(false)
    const [isDataLoading, setIsDataLoading] = useState(true)
    const [isUpdatingShipmentStatus, setIsUpdatingShipmentStatus] = useState(false)


    
    const [modalSelectedShipment, setModalSelectedShipmodalSelectedShipment] = useState<null | Shipment>(null)
    const [currentStatus, setCurrentStatus] = useState<currentSelectedStatus>({
        status: ""
    })


    const router = useRouter()

    const shipmentRequestColumnDef = [
        columnHelper.accessor("tracking_number", {
            header: "Tracking Number",
            cell: ({ getValue }) => <ShipmentBarcodeCell trackingNumber={getValue()} />
        }),
        columnHelper.accessor("customer_code", {
            header: "Customer Code"
        }),
        columnHelper.accessor("channel", {
            header: "Channel"
        }),
        columnHelper.accessor("status", {
            header: "Status",
            cell: ({ getValue }) => {
                const status = getValue()
                return (
                    <PortalPackageStatusBadge
                        label={getShipmentStatusLabel(status)}
                        variant={getShipmentStatusVariant(status)}
                    />
                )
            }
        }),
        columnHelper.accessor("payment_time", {
            header: "Payment Time",
            cell: ({ getValue }) => {
                const val = getValue() as unknown as string
                if (!val) return "-"
                // Handle raw "before" / "after" or "pay_before_shipment" / "pay_after_shipment"
                if (val === "before" || val === "pay_before_shipment") return "Pay before shipment"
                if (val === "after" || val === "pay_after_shipment") return "Pay after shipment"
                return val.replaceAll("_", " ")
            }
        }),
        columnHelper.accessor("paid_for", {
            header: "Paid For",
            cell: ({ getValue }) => {
                const paid = getValue()
                return (
                    <span className={`portal-packages__badge ${paid ? "portal-packages__badge--green" : "portal-packages__badge--muted"}`}>
                        {paid ? "Yes" : "No"}
                    </span>
                )
            }
        }),
        columnHelper.display({
            id: "status_updated_at",
            header: "Last Updated",
            cell: ({ row }) => {
                const raw = getShipmentDisplayUpdatedAt(row.original)
                if (!raw) return <span>-</span>
                const dt = new Date(raw)
                return (
                    <span title={dt.toLocaleString()}>
                        {dt.toDateString()}
                    </span>
                )
            }
        }),
        columnHelper.accessor("created_at", {
            header: "Accepted at",
            cell: ({getValue}) => <span>{new Date(getValue()).toDateString()}</span> 
        }),
        columnHelper.display({
            id: "Details",
            cell: ({row}) => 
            <button
            type="button"
            className="portal-home__table-btn"
            onClick={() => {
                setSelectedShipment(row.original)
                openModal()
            }}>
                View Shipment
            </button>
        })
    ]

    generateTrackingNumber()


    // Fetch Shipment 
    useEffect(() => {
        const fetchShipmentData = async () => {
            try{
                const res = await fetch(`/api/shipments`, {
                    method: "GET",
                    credentials: "include"
                })

                const data = await res.json()
                
                if(!res.ok){
                    toast.error(data.message)
                    return
                }

                setShipments(data.data)
            }
            catch(err){
                toast.error("Cannot fetch Shipment Data")
                console.error(err)
            }
            finally{
                setIsDataLoading(false) 
            }
        }

        fetchShipmentData()
    
    }, [shipmentTrigger])



    // Update Shipment Status
    const updateShipmentStatus = async() => {
        setIsUpdatingShipmentStatus(true)
        try{
            const res = await fetch(`/api/shipments/shipment-status/${modalSelectedShipment?.id}`, {
                method: "PUT",
                credentials: "include",
                headers: {
                    "Content-Type" : "application/json"
                },
                body: JSON.stringify({
                    status: currentStatus.status
                })
            })

            const result = await res.json()

            if(!res.ok){
                toast.error(result.message)
                return
            }

            toast.success("Shipment Status successfully updated")
            router.refresh()

        }
        catch(err){
            toast.error("ERR:: Updating shipment Status")
            console.error(err)
        }
        finally{
            setIsUpdatingShipmentStatus(false)
        }
    }

    const deleteShipments = async (rows: Shipment[]) => {
        const ids = rows.map((row) => String(row.id))
        try {
            const results = await deleteSelectedRows(ids, (id) =>
                fetch(`/api/shipments/${id}`, {
                    method: "DELETE",
                    credentials: "include",
                })
            )

            const failureMessage = formatDeleteFailures(results)
            if (failureMessage) {
                if (/unauthorized/i.test(failureMessage)) {
                    toast.error("Session expired. Please sign in again.")
                    router.push("/auth/login")
                    return
                }
                toast.error(failureMessage)
                return
            }

            setShipments((prev) => prev.filter((item) => !ids.includes(String(item.id))))
            toast.success(`${ids.length} shipment(s) deleted.`)
        } catch (err) {
            console.error(err)
            toast.error("Failed to delete selected shipments.")
        }
    }

    const data = sortShipmentsByRecentUpdate(
        shipments.filter((x) => {
            const statusOk = matchesStatusFilter(x.status, filterValues.status)
            if (!statusOk) return false
            if (!channelFilter) return true
            const ch = (x.channel || "").toLowerCase()
            if (channelFilter === "air_gz") return ch.includes("gz") || ch === "air"
            if (channelFilter === "air_hk") return ch.includes("hk")
            return ch === channelFilter.toLowerCase()
        }),
        filterValues.status,
    )


  return (
    <div className="portal-home">
      {isDataLoading ? (
        <div className="portal-home__panel portal-home__loader">
          <DHEIRLoader color="var(--color-dheir-blue)" size={12} />
        </div>
      ) : (
        <>
          <div className="portal-home__stats" role="list" aria-label="Shipments status">
            {[
              { key: "pending_payment", label: "Waiting for payment", Icon: IconClock },
              { key: "ready_to_load", label: "Ready to load", Icon: IconPackage },
              { key: "loading", label: "Loading", Icon: IconPackage },
              { key: "processing", label: "Processing", Icon: IconPackage },
              { key: "shipped", label: "Shipped", Icon: IconPlane },
              { key: "in_transit", label: "In transit", Icon: IconTruck },
              { key: "arrived", label: "Arrived", Icon: IconInbox },
              { key: "out_for_delivery", label: "Out for delivery", Icon: IconTruck },
              { key: "delivered", label: "Delivered", Icon: IconChecks },
            ].map(({ key, label, Icon }) => {
              const isSelected = filterValues.status === key
              return (
                <button
                  key={key}
                  type="button"
                  className={`portal-home__stat-card portal-home__stat-card--clickable${isSelected ? " portal-home__stat-card--active" : ""}`}
                  role="listitem"
                  aria-pressed={isSelected}
                  onClick={() =>
                    setFilterValues((prev) => ({
                      ...prev,
                      status: prev.status === key ? "" : key,
                    }))
                  }
                >
                  <span className="portal-home__stat-card-icon" aria-hidden>
                    <Icon size={22} stroke={1.5} />
                  </span>
                  <span className="portal-home__stat-card-body">
                    <span className="portal-home__stat-card-label">{label}</span>
                    <span className="portal-home__stat-card-value">
                      {shipments.filter((x) => matchesStatusFilter(x.status, key)).length}
                    </span>
                  </span>
                </button>
              )
            })}
          </div>

          <section className="portal-home__panel" aria-label="Filters">
            <div className="portal-home__panel-head">
              <div>
                <h2 className="portal-home__section-title">Filters</h2>
              </div>
              {channelFilter ? (
                <button
                  type="button"
                  className="portal-home__btn portal-home__btn--secondary"
                  onClick={() => setChannelFilter("")}
                >
                  Channel: {channelFilter.replaceAll("_", " ").toUpperCase()} (Clear)
                </button>
              ) : null}
            </div>
            <SearchComponent state={filterValues} setState={setFilterValues} />
          </section>

          <section className="portal-home__panel" aria-labelledby="shipment-records-heading">
            <div className="portal-home__panel-head">
              <div>
                <h2 id="shipment-records-heading" className="portal-home__section-title">
                  Shipment records
                </h2>
                <p className="portal-home__section-sub">
                  A live overview of all shipments in the system.
                </p>
              </div>
            </div>
            {shipments ? (
              <Table
                importedData={data}
                columnDef={shipmentRequestColumnDef}
                globalFilter={filterValues.search}
                pageSize={15}
                enableRowSelection
                getRowId={(row) => String(row.id)}
                onDeleteSelected={deleteShipments}
              />
            ) : null}
          </section>
        </>
      )}
    </div>
  )
}

export default Page