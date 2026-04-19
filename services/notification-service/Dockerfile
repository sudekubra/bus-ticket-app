FROM python:3.10-slim
WORKDIR /app
ENV PYTHONUNBUFFERED=1
COPY services/notification-service/requirements.txt ./requirements.txt
RUN pip install --no-cache-dir -r requirements.txt
COPY services/notification-service/ ./
CMD ["python", "main.py"]
