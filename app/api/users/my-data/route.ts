import { NextResponse } from "next/server";
import type { DatabaseError, PoolClient } from "pg";
import { clearSession, getSession } from "@/lib/db/session";
import { pool } from "@/lib/db/db";
import { verifyPassword } from "@/lib/db/password";
import { deleteUserCascade, UserDeleteError } from "@/lib/db/deleteUserCascade";
import { ensureCustomerCode } from "@/lib/customer/customerCode";

export async function GET(){
    try{
        const session = await getSession()

        if (!session) {
            return NextResponse.json({
                success: false,
                message: "Unauthorized"
            }, { status: 401 })
        }

        const res = await pool.query(`
            SELECT u.id, u.email, u.first_name, u.last_name, u.phone, u.role, u.profile_img, u.created_at, u.email_verified, c.code 
            FROM users u
            LEFT JOIN customers c ON u.id = c.user_id
            WHERE u.id = $1
            LIMIT 1    
        `, [session.user_id])

        if (res.rows.length === 0){
            return NextResponse.json({
                success: false,
                message: "Error! Data does not exist"
            }, {status: 404})
        }

        const userData = res.rows[0]
        if (!userData.code?.trim()) {
            userData.code = await ensureCustomerCode(userData.id, userData.first_name)
        }

        return NextResponse.json({
            success: true,
            message: "Successfully retrieved user details",
            data: userData            
        }, {status: 200})
    }
    catch(err){
        console.error("ERROR FETCHING USER DATA", err)
        return NextResponse.json({
            success: false,
            message: "Error fetching user Data"
        }, { status: 500 })
    }
}


export async function PUT(request: Request){
    
    try{
        const session = await getSession()

        if(!session){
            return NextResponse.json({
                success: false,
                message: "Unauthorized"
            }, {status: 401})
        } 

        const body = await request.json()

        if(String(body.first_name).length < 2 || String(body.last_name).length < 2){
            return NextResponse.json({
                success: false,
                message: "Characters cannot be less than 2"
            }, {status: 400})
        } 
        

        const updatedData = await pool.query(`
            UPDATE users
            SET first_name = $1, last_name = $2, phone = $3
            WHERE id = $4
            RETURNING *
        `, [body.first_name, body.last_name, body.phone, session.user_id])

        return NextResponse.json({
            success: true,
            data: updatedData.rows[0]
        }, {status: 200})
    }
    catch(err){
        console.error("SERVER ERROR", err)
        return NextResponse.json({
            success: false,
            message: "Something went wrong"
        }, {status: 500})
    }
}

export async function DELETE(request: Request) {
    let client: PoolClient | null = null;
    let began = false;

    try {
        const session = await getSession();

        if (!session) {
            return NextResponse.json(
                { success: false, message: "Unauthorized" },
                { status: 401 }
            );
        }

        if (session.role !== "customer") {
            return NextResponse.json(
                {
                    success: false,
                    message: "Staff and admin accounts must be removed by a Super Admin.",
                },
                { status: 403 }
            );
        }

        const body = (await request.json().catch(() => ({}))) as { password?: unknown };
        const password = typeof body.password === "string" ? body.password.trim() : "";

        if (!password) {
            return NextResponse.json(
                { success: false, message: "Enter your password to confirm account deletion." },
                { status: 400 }
            );
        }

        const userRes = await pool.query<{
            id: number;
            password: string;
            salt: string;
        }>(
            `SELECT id, password, salt FROM users WHERE id = $1 LIMIT 1`,
            [session.user_id]
        );

        const account = userRes.rows[0];
        if (!account) {
            return NextResponse.json(
                { success: false, message: "Account not found." },
                { status: 404 }
            );
        }

        const passwordMatches = await verifyPassword(password, account.salt, account.password);
        if (!passwordMatches) {
            return NextResponse.json(
                { success: false, message: "Incorrect password. Please try again." },
                { status: 401 }
            );
        }

        client = await pool.connect();
        await client.query("BEGIN");
        began = true;

        await deleteUserCascade(client, session.user_id);
        await client.query("COMMIT");
        began = false;

        await clearSession().catch(() => undefined);

        return NextResponse.json(
            {
                success: true,
                message: "Your account and associated personal data have been permanently deleted.",
            },
            { status: 200 }
        );
    } catch (err) {
        if (client && began) {
            await client.query("ROLLBACK").catch(() => undefined);
        }

        if (err instanceof UserDeleteError) {
            const status = err.message === "User not found" ? 404 : 400;
            return NextResponse.json({ success: false, message: err.message }, { status });
        }

        const dbError = err as DatabaseError;
        console.error("ERROR DELETING OWN ACCOUNT", {
            code: dbError?.code,
            constraint: dbError?.constraint,
            message: dbError?.message,
        });

        return NextResponse.json(
            {
                success: false,
                message: "Unable to delete your account right now. Please contact support@dheirinternational.com.",
            },
            { status: 500 }
        );
    } finally {
        client?.release();
    }
}