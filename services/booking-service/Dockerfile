FROM python:3.10-slim
WORKDIR /app
COPY services/booking-service/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY services/booking-service/ ./
COPY frontend ./frontend
COPY bus-ticket-app ./bus-ticket-app
CMD ["uvicorn", "main:app", "--host", "0.0.0.0", "--port", "8000"]
