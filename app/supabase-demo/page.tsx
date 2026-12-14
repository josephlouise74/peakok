'use client'

import { createClient } from '@/utils/supabase/client'
import { useEffect, useState } from 'react'

interface Todo {
  id: number
  name: string
  is_complete: boolean
  created_at: string
}

export default function SupabaseDemo() {
  const [data, setData] = useState<Todo[] | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function fetchData() {
      try {
        const supabase = createClient()
        // Example query - replace 'todos' with your actual table name
        const { data: tableData, error } = await supabase
          .from('todos')
          .select('*')
        
        if (error) throw error
        setData(tableData as Todo[])
      } catch (err) {
        setError(err instanceof Error ? err.message : 'An error occurred')
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [])

  return (
    <div className="p-8">
      <h1 className="text-2xl font-bold mb-4">Supabase Demo</h1>
      
      {loading && <p>Loading...</p>}
      
      {error && (
        <div className="p-4 bg-red-100 text-red-700 rounded">
          <p>Error: {error}</p>
          <p className="text-sm mt-2">Note: Create a &apos;todos&apos; table in your Supabase database to see data here.</p>
        </div>
      )}
      
      {data && (
        <div>
          <p className="mb-2">Found {data.length} rows:</p>
          <pre className="bg-gray-100 p-4 rounded overflow-auto">
            {JSON.stringify(data, null, 2)}
          </pre>
        </div>
      )}
      
      {!loading && !error && data && data.length === 0 && (
        <p className="text-gray-600">No data found. Create a &apos;todos&apos; table in Supabase to test.</p>
      )}
    </div>
  )
}
