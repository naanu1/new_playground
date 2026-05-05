# AI Playground - PR & Digital Media Dashboard

An interactive chat-based dashboard for PR and digital media analytics with AI-powered insights. Features a US Map Template visualization that converts CSV/XLSX data into interactive dashboards.

## Features

- **Chat Interface**: Interactive chat with AI providers (OpenAI, Claude, Gemini, Groq)
- **US Map Dashboard**: Visualize data on an interactive US map with city/state analytics
- **CSV/XLSX Upload**: Convert spreadsheet data to dashboard format
- **Dashboard Templates**: Select templates using `@dashboard` command
- **Real-time Updates**: AI can modify dashboard data through chat

## Tech Stack

### Frontend
- **Next.js 16** + React 19 + TypeScript
- **Tailwind CSS 4** for styling
- **D3.js** + **TopoJSON** for map visualization

### Backend
- **FastAPI** (Python)
- **LangChain** for LLM integrations
- **Pandas** + **OpenPyXL** for data conversion

## Getting Started

### Prerequisites
- Node.js 20+
- Python 3.12+
- API keys for at least one LLM provider (OpenAI, Anthropic, Google, or Groq)

### Installation

1. **Clone the repository**
   ```bash
   git clone <repo-url>
   cd ai-playground
   ```

2. **Install frontend dependencies**
   ```bash
   npm install
   ```

3. **Install Python dependencies**
   ```bash
   cd backend
   pip install -r requirements.txt
   cd ..
   ```

4. **Set up environment variables**
   
   Create a `.env.local` file in the project root:
   ```env
   # OpenAI
   OPENAI_API_KEY=your_openai_key
   
   # Anthropic (Claude)
   ANTHROPIC_API_KEY=your_anthropic_key
   
   # Google (Gemini)
   GOOGLE_API_KEY=your_google_key
   
   # Groq
   GROQ_API_KEY=your_groq_key
   ```

### Running the Application

**Start the backend API:**
```bash
cd backend
uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

**Start the frontend (in a new terminal):**
```bash
npm run dev
```

**Or use the combined command:**
```bash
npm run api   # Backend
npm run dev   # Frontend (new terminal)
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

## Usage

1. **Start a new chat** or continue an existing one
2. **Type `@dashboard`** to select the US Map Template
3. **Upload a CSV or XLSX file** with location data
4. **Click Send** to generate the dashboard
5. **Wait 5 seconds** - the dashboard will appear with an AI analysis
6. **Ask the AI** to modify the dashboard data through chat

### CSV/XLSX Format
Your spreadsheet should contain columns like:
- `city`, `state` - Location data
- `brand` or `entity` - Company/brand name
- `score` or `rating` - Numerical score
- `mentions`, `sentiment` - PR metrics

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/state` | GET/POST | Get/save chat state |
| `/chat/{id}/data` | GET/POST | Get/save dashboard data |
| `/api/chat` | POST | Send message to LLM |
| `/upload-csv` | POST | Upload CSV/XLSX file |
| `/health` | GET | Health check |

## Project Structure

```
ai-playground/
├── app/                    # Next.js frontend
│   ├── page.tsx           # Main chat interface
│   ├── UsMapDashboard.tsx # Dashboard component
│   └── globals.css        # Styles
├── backend/               # FastAPI backend
│   ├── main.py           # API endpoints
│   ├── csv_converter.py  # CSV/XLSX to JSON
│   └── data/             # Chat storage
├── public/               # Static assets
└── tests/                # Playwright tests
```

## Security Notes

- **Never commit `.env` files** - they are ignored by `.gitignore`
- **API keys are read from environment variables** - no hardcoded secrets
- **Chat data is stored locally** in `backend/data/`

## License

MIT
